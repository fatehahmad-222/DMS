import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';
import { z } from 'zod';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const optionalText = z.preprocess(emptyToNull, z.string().trim().nullable().optional());
const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());

const generateRetailerCode = (name: string) => {  return name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'RETAILER';
};

const retailerSchema = z.object({
  name: z.string().trim().min(1),
  ownerName: optionalText,
  phone: optionalText,
  routeId: optionalUuid,
  outletClass: z.enum(['A', 'B', 'C']).default('C'),
  creditLimit: z.coerce.number().nonnegative().default(0),
  creditDays: z.coerce.number().int().nonnegative().default(0),
  status: z.enum(['pending', 'active', 'blocked']).default('active'),
});

function parseListQuery(raw: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 1));
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search: typeof raw.search === 'string' && raw.search.trim() ? raw.search.trim() : undefined,
    sort: raw.sort === 'recent' ? 'created_at desc, name asc' : 'name asc',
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
    const denied = denyPermission(user.permissions, 'retailer:view');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const raw: Record<string, unknown> = {};
    searchParams.forEach((value, key) => { raw[key] = value; });
    const q = parseListQuery(raw);

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const conditions = ['tenant_id = $1', 'deleted_at is null'];
      const values: unknown[] = [tenantId];
      let idx = 1;
      if (q.search) {
        idx += 1;
        values.push(`%${q.search}%`);
        conditions.push(`(code ilike $${idx} or name ilike $${idx})`);
      }
      const where = conditions.join(' and ');

      const countResult = await client.query<{ total: number }>(
        `select count(*)::int as total from retailers where ${where}`, values,
      );
      const rows = await client.query<{
        id: string; code: string; name: string; owner_name: string | null; phone: string | null;
        email: string | null; route_id: string | null; outlet_class: string; credit_limit: string;
        credit_days: number; status: string; balance: string;
      }>(
        `select id, code, name, owner_name, phone, email, route_id, outlet_class, credit_limit, credit_days, status, balance
         from retailers where ${where} order by ${q.sort} limit $${values.length + 1} offset $${values.length + 2}`,
        [...values, q.pageSize, q.offset],
      );

      return Response.json({
        data: rows.rows.map((row: any) => ({
          id: row.id, code: row.code, name: row.name, ownerName: row.owner_name ?? null,
          phone: row.phone ?? null, email: row.email ?? null, routeId: row.route_id ?? null,
          outletClass: row.outlet_class, creditLimit: Number(row.credit_limit ?? 0),
          creditDays: row.credit_days ?? 0, status: row.status, balance: Number(row.balance ?? 0),
        })),
        meta: { page: q.page, pageSize: q.pageSize, total: countResult.rows[0]?.total ?? 0 },
      });
    });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const denied = denyPermission(user.permissions, 'retailer:manage');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const body = retailerSchema.parse(await request.json());
    const code = generateRetailerCode(body.name);

      const existing = await client.query<{ count: string }>(
        'select count(*)::text as count from retailers where tenant_id = $1 and lower(code) = lower($2) and deleted_at is null',
        [tenantId, code],
      );
      if (existing.rows[0]?.count !== '0') {
        return Response.json({ error: { code: 'CONFLICT', message: 'A retailer with this code already exists' } }, { status: 409 });
      }

      if (body.routeId) {
        const routeResult = await client.query<{ id: string }>(
          'select id from routes where id = $1 and tenant_id = $2 and deleted_at is null',
          [body.routeId, tenantId],
        );
        if (!routeResult.rows[0]) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, { status: 404 });
        }
      }

      const result = await client.query<{ id: string }>(
        `insert into retailers (tenant_id, code, name, owner_name, phone, route_id,
             outlet_class, credit_limit, credit_days, status, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         returning id`,
        [
          tenantId, code, body.name, body.ownerName ?? null, body.phone ?? null,
          body.routeId ?? null, body.outletClass, body.creditLimit,
          body.creditDays, body.status, user.id,
        ],
      );

      return Response.json({ data: { id: result.rows[0].id, code: code } }, { status: 201 });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
