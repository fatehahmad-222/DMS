import type { QueryResultRow } from 'pg';
import type { AuthUser, RoleSummary } from '@dms/shared';
import { errors, expandPermissions } from '@dms/shared';
import { hashPassword, verifyPassword } from '@dms/db';
import { config } from '../config.js';
import { query } from '../db.js';
import { hashToken, signSession, verifySession } from './session.js';

interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

interface LoginUserRow extends QueryResultRow {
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

interface SessionRow extends QueryResultRow {
  id: string;
  user_id: string;
  tenant_id: string | null;
  token_hash: string | null;
}

interface RoleRow extends QueryResultRow {
  id: string;
  code: string;
  name: string;
  permission_code: string | null;
}

interface ScopeRow extends QueryResultRow {
  scope_type: string;
  scope_id: string;
}

const userSelect = `
  select u.id, u.tenant_id, u.email, u.full_name, u.phone, u.password_hash, u.locale,
         u.is_platform_admin, u.must_change_password, u.status,
         t.name as tenant_name, t.code as tenant_code, t.currency as tenant_currency,
         t.locale as tenant_locale, t.status as tenant_status, t.branding->>'logo_url' as tenant_logo_url
  from users u
  left join tenants t on t.id = u.tenant_id
`;

const loginUserSql = `${userSelect}
  where lower(u.email) = lower($1) and u.deleted_at is null
  limit 1
`;

const userByIdSql = `${userSelect}
  where u.id = $1 and u.deleted_at is null
  limit 1
`;

const dummyHash = hashPassword('invalid-password', '00000000000000000000000000000000');

async function recordAttempt(
  email: string | null,
  success: boolean,
  meta: RequestMeta,
): Promise<void> {
  try {
    await query(
      'insert into auth_attempts (email, ip, success, user_agent) values ($1, $2, $3, $4)',
      [email?.slice(0, 320) ?? null, meta.ip ?? null, success, meta.userAgent?.slice(0, 500) ?? null],
    );
  } catch {
    // Authentication must not fail because telemetry could not be recorded.
  }
}

function tenantBlocked(status: string | null): boolean {
  return status === 'suspended' || status === 'cancelled';
}

export async function login(
  email: string,
  password: string,
  meta: RequestMeta,
): Promise<{ token: string; user: AuthUser; sessionId: string }> {
  const result = await query<LoginUserRow>(loginUserSql, [email.trim()]);
  const row = result.rows[0];
  const passwordValid = verifyPassword(password, row?.password_hash ?? dummyHash);

  if (!row || !passwordValid) {
    await recordAttempt(email, false, meta);
    throw errors.unauthenticated('Invalid email or password');
  }
  if (row.status !== 'active') {
    await recordAttempt(email, false, meta);
    throw errors.forbidden('This account is disabled. Contact your administrator.');
  }
  if (!row.is_platform_admin && tenantBlocked(row.tenant_status)) {
    await recordAttempt(email, false, meta);
    throw errors.forbidden('This organization is suspended. Contact support.');
  }

  const { token, sessionId } = await signSession({
    userId: row.id,
    tenantId: row.tenant_id,
  });

  await query(
    `insert into user_sessions (id, user_id, tenant_id, token_hash, ip, user_agent)
     values ($1, $2, $3, $4, $5, $6)`,
    [sessionId, row.id, row.tenant_id, hashToken(token), meta.ip ?? null, meta.userAgent ?? null],
  );
  await query('update users set last_login_at = now() where id = $1', [row.id]);
  await recordAttempt(email, true, meta);

  const user = await loadAuthUser(row.id);
  return { token, user, sessionId };
}

export async function loadAuthUser(userId: string): Promise<AuthUser> {
  const userResult = await query<LoginUserRow>(userByIdSql, [userId]);
  const row = userResult.rows[0];
  if (!row) throw errors.unauthenticated();

  if (row.status !== 'active') throw errors.unauthenticated('Session is no longer active');
  if (!row.is_platform_admin && tenantBlocked(row.tenant_status)) {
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
      query<RoleRow>(
        `select r.id, r.code, r.name, rp.permission_code
         from user_roles ur
         join roles r on r.id = ur.role_id
         left join role_permissions rp on rp.role_id = r.id
         where ur.user_id = $1 and ur.tenant_id = $2
         order by r.code, rp.permission_code`,
        [row.id, row.tenant_id],
      ),
      query<ScopeRow>(
        'select scope_type, scope_id from user_scopes where user_id = $1 and tenant_id = $2',
        [row.id, row.tenant_id],
      ),
      query<{ id: string }>(
        'select id from staff where user_id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [row.id, row.tenant_id],
      ),
      query<{ id: string }>(
        'select id from retailers where portal_user_id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [row.id, row.tenant_id],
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

export async function authenticateToken(
  token: string,
): Promise<{ user: AuthUser; sessionId: string }> {
  let claims;
  try {
    claims = await verifySession(token);
  } catch {
    throw errors.unauthenticated('Session is invalid or has expired');
  }

  const sessionResult = await query<SessionRow>(
    `select id, user_id, tenant_id, token_hash
     from user_sessions
     where id = $1 and user_id = $2 and revoked_at is null
       and created_at > now() - make_interval(days => $3)`,
    [claims.sid, claims.sub, config.sessionTtlDays],
  );
  const session = sessionResult.rows[0];
  if (!session) throw errors.unauthenticated('Session has been revoked');
  if (!session.token_hash || session.token_hash !== hashToken(token)) {
    throw errors.unauthenticated('Session is invalid');
  }
  if ((session.tenant_id ?? null) !== (claims.tid ?? null)) {
    throw errors.unauthenticated('Session is invalid');
  }

  const user = await loadAuthUser(session.user_id);
  if ((user.tenantId || null) !== session.tenant_id) {
    throw errors.unauthenticated('Session is invalid');
  }

  void query(
    "update user_sessions set last_seen_at = now() where id = $1 and last_seen_at < now() - interval '5 minutes'",
    [session.id],
  ).catch(() => undefined);

  return { user, sessionId: session.id };
}

export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  try {
    const claims = await verifySession(token);
    await query('update user_sessions set revoked_at = now() where id = $1 and revoked_at is null', [
      claims.sid,
    ]);
  } catch {
    // Logout is idempotent; expired or malformed tokens still clear the cookie.
  }
}

export async function changePassword(input: {
  userId: string;
  sessionId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const result = await query<{ password_hash: string | null; tenant_id: string | null }>(
    'select password_hash, tenant_id from users where id = $1 and deleted_at is null',
    [input.userId],
  );
  const row = result.rows[0];
  if (!row) throw errors.unauthenticated();
  if (!verifyPassword(input.currentPassword, row.password_hash)) {
    throw errors.validation('Current password is incorrect');
  }
  if (verifyPassword(input.newPassword, row.password_hash)) {
    throw errors.validation('New password must be different from the current password');
  }

  await query(
    `update users
     set password_hash = $2, must_change_password = false, updated_at = now(), updated_by = id
     where id = $1`,
    [input.userId, hashPassword(input.newPassword)],
  );
  await query(
    'update user_sessions set revoked_at = now() where user_id = $1 and id <> $2 and revoked_at is null',
    [input.userId, input.sessionId],
  );
}
