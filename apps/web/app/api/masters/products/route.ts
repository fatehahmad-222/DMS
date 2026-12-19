import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';
import { z } from 'zod';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const optionalText = z.preprocess(emptyToNull, z.string().trim().nullable().optional());
const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());

const productSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  nameUr: optionalText,
  description: optionalText,
  barcode: optionalText,
  companyId: optionalUuid,
  brandId: optionalUuid,
  categoryId: optionalUuid,
  taxGroupId: optionalUuid,
  baseUom: z.preprocess(emptyToNull, z.string().trim().max(20).nullable().optional()),
  packSize: z.coerce.number().positive().default(1),
  mrp: z.coerce.number().nonnegative().default(0),
  purchasePrice: z.coerce.number().nonnegative().default(0),
  tradePrice: z.coerce.number().nonnegative().default(0),
  retailerMarginPct: z.coerce.number().nonnegative().default(0),
  trackBatch: z.coerce.boolean().default(false),
  trackExpiry: z.coerce.boolean().default(false),
  shelfLifeDays: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    z.coerce.number().int().positive().nullable().optional(),
  ),
  minStock: z.coerce.number().nonnegative().default(0),
  reorderLevel: z.coerce.number().nonnegative().default(0),
  maxStock: z.coerce.number().nonnegative().default(0),
  status: z.enum(['active', 'discontinued']).default('active'),
});

function parseListQuery(raw: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 1));
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search:
      typeof raw.search === 'string' && raw.search.trim()
        ? raw.search.trim()
        : typeof raw.q === 'string' && raw.q.trim()
          ? raw.q.trim()
          : undefined,
    sort: raw.sort === 'recent' ? 'p.created_at desc, p.name asc' : 'p.name asc',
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
    const denied = denyPermission(user.permissions, 'product:view');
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
      const conditions = ['p.tenant_id = $1', 'p.deleted_at is null'];
      const values: unknown[] = [tenantId];
      if (q.search) {
        values.push(`%${q.search}%`);
        conditions.push(`(p.code ilike $${values.length} or p.name ilike $${values.length} or p.barcode ilike $${values.length})`);
      }
      const where = conditions.join(' and ');

      const countResult = await client.query<{ total: number }>(
        `select count(*)::int as total from products p where ${where}`, values,
      );
      const rows = await client.query(
        `select p.id, p.code, p.name, p.barcode, p.base_uom, p.pack_size, p.mrp, p.purchase_price,
                p.trade_price, p.status, p.company_id, p.category_id, p.brand_id,
                co.name as company_name, ca.name as category_name, br.name as brand_name
         from products p
         left join companies co on co.id = p.company_id
         left join categories ca on ca.id = p.category_id
         left join brands br on br.id = p.brand_id
         where ${where}
         order by ${q.sort}
         limit $${values.length + 1} offset $${values.length + 2}`,
        [...values, q.pageSize, q.offset],
      );

      return Response.json({
        data: rows.rows.map((row: any) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          barcode: row.barcode ?? null,
          baseUom: row.base_uom,
          packSize: Number(row.pack_size ?? 1),
          mrp: Number(row.mrp ?? 0),
          purchasePrice: Number(row.purchase_price ?? 0),
          tradePrice: Number(row.trade_price ?? 0),
          status: row.status,
          companyId: row.company_id ?? null,
          companyName: row.company_name ?? null,
          categoryId: row.category_id ?? null,
          categoryName: row.category_name ?? null,
          brandId: row.brand_id ?? null,
          brandName: row.brand_name ?? null,
        })),
        meta: { page: q.page, pageSize: q.pageSize, total: countResult.rows[0]?.total ?? 0 },
      });
    });
  } catch (e) {
    console.error('[products] list failed', e);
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
    const denied = denyPermission(user.permissions, 'product:manage');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const body = productSchema.parse(await request.json());

      const existing = await client.query<{ count: string }>(
        'select count(*)::text as count from products where tenant_id = $1 and lower(code) = lower($2) and deleted_at is null',
        [tenantId, body.code],
      );
      if (existing.rows[0]?.count !== '0') {
        return Response.json({ error: { code: 'CONFLICT', message: 'A product with this code already exists' } }, { status: 409 });
      }

      let companyId = body.companyId ?? null;
      if (companyId) {
        const companyResult = await client.query<{ id: string }>(
          'select id from companies where id = $1 and tenant_id = $2 and deleted_at is null',
          [companyId, tenantId],
        );
        if (!companyResult.rows[0]) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Company not found' } }, { status: 404 });
        }
      } else {
        const companyResult = await client.query<{ id: string }>(
          'select id from companies where tenant_id = $1 and deleted_at is null order by name asc limit 1',
          [tenantId],
        );
        if (!companyResult.rows[0]) {
          return Response.json(
            { error: { code: 'VALIDATION_ERROR', message: 'Create a company before adding products' } },
            { status: 400 },
          );
        }
        companyId = companyResult.rows[0].id;
      }

      if (body.brandId) {
        const brandResult = await client.query<{ id: string }>(
          'select id from brands where id = $1 and tenant_id = $2 and deleted_at is null',
          [body.brandId, tenantId],
        );
        if (!brandResult.rows[0]) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Brand not found' } }, { status: 404 });
        }
      }

      if (body.categoryId) {
        const categoryResult = await client.query<{ id: string }>(
          'select id from categories where id = $1 and tenant_id = $2 and deleted_at is null',
          [body.categoryId, tenantId],
        );
        if (!categoryResult.rows[0]) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Category not found' } }, { status: 404 });
        }
      }

      if (body.taxGroupId) {
        const taxResult = await client.query<{ id: string }>(
          'select id from tax_groups where id = $1 and tenant_id = $2 and deleted_at is null',
          [body.taxGroupId, tenantId],
        );
        if (!taxResult.rows[0]) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Tax group not found' } }, { status: 404 });
        }
      }

      const result = await client.query<{ id: string }>(
        `insert into products (tenant_id, company_id, brand_id, category_id, tax_group_id,
             code, name, name_ur, description, barcode, base_uom, pack_size,
             mrp, purchase_price, trade_price, retailer_margin_pct,
             track_batch, track_expiry, shelf_life_days,
             min_stock, reorder_level, max_stock, status, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
         returning id`,
        [
          tenantId, companyId, body.brandId ?? null, body.categoryId ?? null, body.taxGroupId ?? null,
          body.code, body.name, body.nameUr ?? null, body.description ?? null, body.barcode ?? null,
          body.baseUom ?? 'PCS', body.packSize, body.mrp, body.purchasePrice, body.tradePrice,
          body.retailerMarginPct, body.trackBatch, body.trackExpiry, body.shelfLifeDays ?? null,
          body.minStock, body.reorderLevel, body.maxStock, body.status, user.id,
        ],
      );

      return Response.json({ data: { id: result.rows[0].id, code: body.code } }, { status: 201 });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    console.error('[products] create failed', e);
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
