import { createHash } from 'node:crypto';
import { jwtVerify, type JWTPayload } from 'jose';
import { PoolClient } from 'pg';
import { pool, query } from './db.js';
import type { AuthUser, RoleSummary } from '@dms/shared';
import { errors, expandPermissions } from '@dms/shared';

export const SESSION_COOKIE = 'dms_session';
const ISSUER = 'dms';
const AUDIENCE = 'dms-api';
const secret = new TextEncoder().encode(process.env.AUTH_SECRET!);

export interface SessionClaims extends JWTPayload {
  sid: string;
  tid: string | null;
}

export async function verifySession(token: string): Promise<SessionClaims> {
  const { payload } = await jwtVerify(token, secret, {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: ['HS256'],
  });
  if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
    throw new Error('invalid session token');
  }
  return payload as SessionClaims;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function withTenantClient<T>(
  ctx: { tenantId: string | null; platformAdmin: boolean },
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.tenant_id', $1::text, true)", [ctx.tenantId ?? '']);
    await client.query("select set_config('app.platform_admin', $1::text, true)", [String(ctx.platformAdmin)]);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function authenticateToken(token: string): Promise<{ user: AuthUser; sessionId: string }> {
  let claims;
  try {
    claims = await verifySession(token);
  } catch {
    throw errors.unauthenticated('Session is invalid or has expired');
  }

  return withTenantClient({ tenantId: claims.tid, platformAdmin: false }, async (client) => {
    const sessionResult = await client.query<{
      id: string; user_id: string; tenant_id: string | null; token_hash: string | null;
    }>(
      `select id, user_id, tenant_id, token_hash
       from user_sessions
       where id = $1 and user_id = $2 and revoked_at is null
         and created_at > now() - make_interval(days => $3)`,
      [claims.sid, claims.sub, 30],
    );
    const session = sessionResult.rows[0];
    if (!session) throw errors.unauthenticated('Session has been revoked');
    if (!session.token_hash || session.token_hash !== hashToken(token)) {
      throw errors.unauthenticated('Session is invalid');
    }
    if ((session.tenant_id ?? null) !== (claims.tid ?? null)) {
      throw errors.unauthenticated('Session is invalid');
    }

    const user = await loadAuthUser(client, session.user_id);
    return { user, sessionId: session.id };
  });
}

interface LoginUserRow {
  id: string;
  tenant_id: string | null;
  email: string;
  full_name: string;
  phone: string | null;
  password_hash: string | null;
  locale: string;
  is_platform_admin: boolean;
  must_change_password: boolean;
  status: string;
  tenant_name: string | null;
  tenant_code: string | null;
  tenant_currency: string | null;
  tenant_locale: string | null;
  tenant_status: string | null;
  tenant_logo_url: string | null;
}

async function loadAuthUser(client: PoolClient, userId: string): Promise<AuthUser> {
  const userResult = await client.query<LoginUserRow>(
    `select u.id, u.tenant_id, u.email, u.full_name, u.phone, u.password_hash, u.locale,
            u.is_platform_admin, u.must_change_password, u.status,
            t.name as tenant_name, t.code as tenant_code, t.currency as tenant_currency,
            t.locale as tenant_locale, t.status as tenant_status, t.branding->>'logo_url' as tenant_logo_url
     from users u
     left join tenants t on t.id = u.tenant_id
     where u.id = $1 and u.deleted_at is null
     limit 1`,
    [userId],
  );
  const row = userResult.rows[0];
  if (!row) throw errors.unauthenticated();

  if (row.status !== 'active') throw errors.unauthenticated('Session is no longer active');
  if (!row.is_platform_admin && (row.tenant_status === 'suspended' || row.tenant_status === 'cancelled')) {
    throw errors.forbidden('This organization is suspended. Contact support.');
  }

  let roles: RoleSummary[] = [];
  let permissions: string[] = row.is_platform_admin ? ['*'] : [];
  let branchIds: string[] = [];
  let routeIds: string[] = [];
  let warehouseIds: string[] = [];
  let staffId: string | null = null;
  let retailerId: string | null = null;

  if (row.tenant_id) {
    const [roleResult, scopeResult, staffResult, retailerResult] = await Promise.all([
      client.query(
        `select r.id, r.code, r.name, rp.permission_code
         from user_roles ur
         join roles r on r.id = ur.role_id
         left join role_permissions rp on rp.role_id = r.id
         where ur.user_id = $1 and ur.tenant_id = $2
         order by r.code, rp.permission_code`,
        [userId, row.tenant_id],
      ),
      client.query(
        'select scope_type, scope_id from user_scopes where user_id = $1 and tenant_id = $2',
        [userId, row.tenant_id],
      ),
      client.query(
        'select id from staff where user_id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [userId, row.tenant_id],
      ),
      client.query(
        'select id from retailers where portal_user_id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [userId, row.tenant_id],
      ),
    ]);

    const roleMap = new Map<string, RoleSummary>();
    const permissionSet = new Set<string>();
    for (const item of roleResult.rows) {
      roleMap.set(item.id, { id: item.id, code: item.code, name: item.name });
      if (item.permission_code) permissionSet.add(item.permission_code);
    }
    roles = Array.from(roleMap.values());
    permissions = Array.from(expandPermissions(Array.from(permissionSet)));
    for (const scope of scopeResult.rows) {
      if (scope.scope_type === 'branch') branchIds.push(scope.scope_id);
      if (scope.scope_type === 'route') routeIds.push(scope.scope_id);
      if (scope.scope_type === 'warehouse') warehouseIds.push(scope.scope_id);
    }
    branchIds = Array.from(new Set(branchIds));
    routeIds = Array.from(new Set(routeIds));
    warehouseIds = Array.from(new Set(warehouseIds));
    staffId = staffResult.rows[0]?.id ?? null;
    retailerId = retailerResult.rows[0]?.id ?? null;
  }

  return {
    id: row.id,
    tenantId: row.tenant_id ?? '',
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    isPlatformAdmin: row.is_platform_admin,
    roles,
    permissions,
    branchIds,
    routeIds,
    warehouseIds,
    staffId,
    retailerId,
    locale: row.locale,
    mustChangePassword: row.must_change_password,
    tenant: row.tenant_id
      ? {
          id: row.tenant_id,
          name: row.tenant_name ?? '',
          code: row.tenant_code ?? '',
          currency: row.tenant_currency ?? 'PKR',
          locale: row.tenant_locale ?? 'en',
          status: row.tenant_status ?? 'active',
          logoUrl: row.tenant_logo_url,
        }
      : null,
  };
}

export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  try {
    const claims = await verifySession(token);
    await query(
      'update user_sessions set revoked_at = now() where id = $1 and revoked_at is null',
      [claims.sid],
    );
  } catch {
    // Logout is idempotent; expired or malformed tokens still clear the cookie.
  }
}
