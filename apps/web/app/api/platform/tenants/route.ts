import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { hashPassword } from '@/lib/password';
import { z } from 'zod';
import { errors } from '@dms/shared';

function parseListQuery(raw: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 1));
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search: typeof raw.search === 'string' ? raw.search : undefined,
  };
}

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    if (!user.isPlatformAdmin) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const raw: Record<string, unknown> = {};
    searchParams.forEach((value, key) => { raw[key] = value; });
    const q = parseListQuery(raw);

    const conditions = ['t.deleted_at is null'];
    const values: unknown[] = [];
    let idx = 1;
    if (q.search) {
      idx += 1;
      values.push(`%${q.search}%`);
      conditions.push(`(t.name ilike $${idx} or t.code ilike $${idx})`);
    }
    const status =
      typeof raw['filter.status'] === 'string'
        ? raw['filter.status']
        : typeof raw.status === 'string'
          ? raw.status
          : undefined;
    if (status && ['trial', 'active', 'suspended', 'cancelled'].includes(status)) {
      idx += 1;
      values.push(status);
      conditions.push(`t.status = $${idx}`);
    }
    const where = conditions.join(' and ');

    return await withTenantClient({ tenantId: null, platformAdmin: true }, async (client) => {
      const countResult = await client.query<{ total: number }>(
        `select count(*)::int as total from tenants t where ${where}`, values,
      );
      const orderMap: Record<string, string> = { name: 't.name', code: 't.code', status: 't.status', createdAt: 't.created_at' };
      const orderCol = orderMap[raw.sort as string] ?? 't.created_at';
      const orderDir = (raw.sort as string)?.startsWith('-') ? 'desc' : 'asc';

      const rows = await client.query<{
        id: string; code: string; name: string; currency: string; locale: string; status: string;
        plan_id: string | null; plan_name: string | null; plan_code: string | null;
        trial_ends_at: Date | string | null; created_at: Date | string;
        user_count: number; invoices_this_month: number; storage_bytes: string;
      }>(
        `select t.id, t.code, t.name, t.currency, t.locale, t.status,
                t.plan_id, p.name as plan_name, p.code as plan_code,
                t.trial_ends_at, t.created_at,
                (select count(*)::int from users u where u.tenant_id = t.id and u.deleted_at is null) as user_count,
                (select count(*)::int from invoices i where i.tenant_id = t.id and i.invoice_date >= date_trunc('month', current_date)::date) as invoices_this_month,
                coalesce((select sum(f.size_bytes) from files f where f.tenant_id = t.id and f.deleted_at is null), 0)::bigint as storage_bytes
         from tenants t
         left join plans p on p.id = t.plan_id
         where ${where} order by ${orderCol} ${orderDir} limit $${values.length + 1} offset $${values.length + 2}`,
        [...values, q.pageSize, q.offset],
      );

      return Response.json({
        data: rows.rows.map((row: any) => ({
          id: row.id, code: row.code, name: row.name, currency: row.currency, locale: row.locale, status: row.status,
          planId: row.plan_id, planName: row.plan_name, planCode: row.plan_code,
          trialEndsAt: row.trial_ends_at instanceof Date ? row.trial_ends_at.toISOString() : row.trial_ends_at ?? null,
          createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at ?? undefined,
          usage: { users: row.user_count, invoicesThisMonth: row.invoices_this_month, storageMb: Math.round(Number(row.storage_bytes) / (1024 * 1024)) },
        })),
        meta: { page: q.page, pageSize: q.pageSize, total: countResult.rows[0]?.total ?? 0 },
      });
    });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}

const createTenantSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  code: z
    .string()
    .trim()
    .min(2, 'Code is required')
    .max(20, 'Code is too long')
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letters, numbers, dashes, or underscores'),
  planId: z.string().uuid('Select a valid plan').optional().nullable().or(z.literal('')),
  status: z.enum(['trial', 'active']).default('trial'),
  trialEndsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional().nullable().or(z.literal('')),
  currency: z.enum(['PKR', 'USD', 'AED']).default('PKR'),
  locale: z.enum(['en', 'ur']).default('en'),
  ownerName: z.string().trim().min(2, 'Owner name is required').max(120),
  ownerEmail: z.string().trim().toLowerCase().email('Invalid email address'),
  ownerPassword: z.string().min(8, 'Use at least 8 characters').max(128),
});

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    if (!user.isPlatformAdmin) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } }, { status: 403 });
    }

    const body = createTenantSchema.parse(await request.json());
    const code = body.code.toUpperCase();
    const planId = body.planId ? body.planId : null;
    const trialEndsAt =
      body.status === 'trial'
        ? body.trialEndsAt || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        : null;

    return await withTenantClient({ tenantId: null, platformAdmin: true }, async (client) => {
      const codeCheck = await client.query<{ count: string }>(
        'select count(*)::text as count from tenants where lower(code) = lower($1)', [code],
      );
      if (codeCheck.rows[0]?.count !== '0') {
        throw errors.conflict('An organization with this code already exists');
      }

      const emailCheck = await client.query<{ count: string }>(
        'select count(*)::text as count from users where lower(email) = lower($1) and deleted_at is null',
        [body.ownerEmail],
      );
      if (emailCheck.rows[0]?.count !== '0') {
        throw errors.conflict('A user with this email already exists');
      }

      if (planId) {
        const plan = await client.query<{ id: string }>('select id from plans where id = $1 and is_active', [planId]);
        if (!plan.rows[0]) {
          throw errors.validation('Selected plan is not available');
        }
      }

      const tenantResult = await client.query<{ id: string }>(
        `insert into tenants (code, name, status, plan_id, trial_ends_at, currency, locale, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, now(), now())
         returning id`,
        [code, body.name, body.status, planId, trialEndsAt, body.currency, body.locale],
      );
      const tenantId = tenantResult.rows[0]!.id;

      await client.query('select provision_tenant($1)', [tenantId]);

      const roleResult = await client.query<{ id: string }>(
        "select id from roles where tenant_id = $1 and code = 'owner' limit 1", [tenantId],
      );
      const ownerRoleId = roleResult.rows[0]?.id;
      if (!ownerRoleId) throw errors.internal('Owner role was not created');

      const ownerResult = await client.query<{ id: string }>(
        `insert into users (tenant_id, email, full_name, password_hash, locale, status, is_platform_admin, must_change_password, created_by)
         values ($1, $2, $3, $4, $5, 'active', false, false, $6)
         returning id`,
        [tenantId, body.ownerEmail, body.ownerName, hashPassword(body.ownerPassword), body.locale, user.id],
      );
      const ownerId = ownerResult.rows[0]!.id;

      await client.query(
        'insert into user_roles (tenant_id, user_id, role_id, created_by) values ($1, $2, $3, $4)',
        [tenantId, ownerId, ownerRoleId, user.id],
      );

      await client.query(
        `insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after)
         values ($1, $2, 'tenant.create', 'tenant', $1, $3::jsonb)`,
        [tenantId, user.id, JSON.stringify({ name: body.name, code, status: body.status, planId })],
      );

      const created = await client.query<{
        id: string; code: string; name: string; currency: string; locale: string; status: string;
        plan_id: string | null; plan_name: string | null; plan_code: string | null;
        trial_ends_at: Date | string | null; created_at: Date | string;
      }>(
        `select t.id, t.code, t.name, t.currency, t.locale, t.status,
                t.plan_id, p.name as plan_name, p.code as plan_code,
                t.trial_ends_at, t.created_at
         from tenants t left join plans p on p.id = t.plan_id
         where t.id = $1`,
        [tenantId],
      );
      const row = created.rows[0]!;

      return Response.json(
        {
          data: {
            id: row.id, code: row.code, name: row.name, currency: row.currency, locale: row.locale,
            status: row.status, planId: row.plan_id, planName: row.plan_name, planCode: row.plan_code,
            trialEndsAt: row.trial_ends_at instanceof Date ? row.trial_ends_at.toISOString() : row.trial_ends_at ?? null,
            createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
            usage: { users: 1, invoicesThisMonth: 0, storageMb: 0 },
            owner: { id: ownerId, email: body.ownerEmail, fullName: body.ownerName },
          },
        },
        { status: 201 },
      );
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    if (e?.code === '23505') {
      return Response.json({ error: { code: 'CONFLICT', message: 'Organization code or email already exists' } }, { status: 409 });
    }
    if (e?.code === 'UNAUTHENTICATED' || e?.code === 'FORBIDDEN' || e?.code === 'VALIDATION_ERROR' || e?.code === 'CONFLICT') {
      return Response.json({ error: { code: e.code, message: e.message } }, { status: e.statusCode ?? 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}

const statusSchema = z.object({
  status: z.enum(['trial', 'active', 'suspended', 'cancelled']),
  reason: z.string().trim().max(500).optional(),
});

export async function PATCH(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    if (!user.isPlatformAdmin) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return Response.json({ error: { code: 'NOT_FOUND', message: 'Tenant not found' } }, { status: 404 });
    }

    return await withTenantClient({ tenantId: null, platformAdmin: true }, async (client) => {
      const body = statusSchema.parse(await request.json());

      const current = await client.query<{ status: string; name: string }>(
        'select status, name from tenants where id = $1 and deleted_at is null for update', [id],
      );
      const before = current.rows[0];
      if (!before) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Tenant not found' } }, { status: 404 });
      }

      await client.query('update tenants set status = $1, updated_at = now() where id = $2', [body.status, id]);
      if (body.status === 'suspended' || body.status === 'cancelled') {
        await client.query(
          'update user_sessions set revoked_at = now() where tenant_id = $1 and revoked_at is null',
          [id],
        );
      }

      const updated = await client.query<{ status: string; name: string }>(
        'select status, name from tenants where id = $1', [id],
      );

      return Response.json({ data: { ...updated.rows[0], previousStatus: before.status } });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
