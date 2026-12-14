import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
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
    const status = typeof raw.status === 'string' ? raw.status : undefined;
    if (status && ['trial', 'active', 'suspended', 'cancelled'].includes(status)) {
      idx += 1;
      values.push(status);
      conditions.push(`t.status = $${idx}`);
    }
    const where = conditions.join(' and ');

    return withTenantClient({ tenantId: null, platformAdmin: true }, async (client) => {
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

    return withTenantClient({ tenantId: null, platformAdmin: true }, async (client) => {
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
