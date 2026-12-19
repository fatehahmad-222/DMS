import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';
import { z } from 'zod';
import { nextDocumentNumber } from '@/lib/doc-number';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
const optionalText = z.preprocess(emptyToNull, z.string().nullable().optional());

const lineSchema = z.object({
  productId: z.string().uuid(),
  qty: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative(),
  discountPct: z.coerce.number().nonnegative().max(100).default(0),
  taxRate: z.coerce.number().nonnegative().default(0),
});

const orderBodySchema = z.object({
  retailerId: z.string().uuid(),
  branchId: z.string().uuid(),
  warehouseId: optionalUuid,
  routeId: optionalUuid,
  salesmanStaffId: optionalUuid,
  orderDate: z.coerce.date(),
  lines: z.array(lineSchema).min(1),
  notes: optionalText,
});

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const denied = denyPermission(user.permissions, 'sale:manage');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const body = orderBodySchema.parse(await request.json());

      const retailerResult = await client.query<{ id: string }>(
        'select id from retailers where id = $1 and tenant_id = $2 and deleted_at is null',
        [body.retailerId, tenantId],
      );
      if (!retailerResult.rows[0]) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Retailer not found' } }, { status: 404 });
      }

      let subtotal = 0;
      for (const line of body.lines) {
        const productResult = await client.query<{ id: string; trade_price: number }>(
          'select id, trade_price from products where id = $1 and tenant_id = $2 and deleted_at is null',
          [line.productId, tenantId],
        );
        const product = productResult.rows[0];
        if (!product) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Product not found' } }, { status: 404 });
        }
        subtotal += (line.unitPrice > 0 ? line.unitPrice : product.trade_price) * line.qty;
      }

      const branchResult = await client.query<{ id: string }>(
        'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [body.branchId, tenantId],
      );
      const branch = branchResult.rows[0];
      if (!branch) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Branch not found' } }, { status: 404 });
      }

      const orderNo = await nextDocumentNumber(client, {
        tenantId,
        branchId: branch.id,
        docType: 'order',
        prefix: 'SO-',
        table: 'sales_orders',
        column: 'order_no',
      });

      const orderResult = await client.query<{ id: string }>(
        `insert into sales_orders (tenant_id, branch_id, warehouse_id, retailer_id, route_id, salesman_staff_id,
             order_date, status, subtotal, total, credit_status, order_no, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,'draft',$8,$8,'ok',$9,$10,$10)
         returning id`,
        [tenantId, branch.id, body.warehouseId ?? null, body.retailerId, body.routeId ?? null, body.salesmanStaffId ?? null, body.orderDate, subtotal, orderNo, user.id],
      );
      const order = orderResult.rows[0];

      for (const line of body.lines) {
        const productResult = await client.query<{ id: string; trade_price: number }>(
          'select id, trade_price from products where id = $1 and tenant_id = $2 and deleted_at is null',
          [line.productId, tenantId],
        );
        const product = productResult.rows[0];
        const unitPrice = line.unitPrice > 0 ? line.unitPrice : product.trade_price;
        const lineTotal = unitPrice * line.qty;
        await client.query(
          `insert into sales_order_lines (tenant_id, sales_order_id, product_id, uom, qty, qty_base, unit_price,
               discount_pct, discount_amount, scheme_discount, tax_rate, tax_amount, line_total)
           values ($1,$2,$3,'PCS',$4,$4,$5,0,0,0,0,0,$6)`,
          [tenantId, order.id, line.productId, line.qty, unitPrice, lineTotal],
        );
      }

      return Response.json({ data: { id: order.id, orderNo, total: subtotal } });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: e.message ?? 'Internal server error' } }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } = await import('@/lib/api-helpers');
  const q = parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'sale:view');
    if (denied) return denied;
    const values: unknown[] = [tenantId];
    const conditions = ['o.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(o.order_no ilike $${values.length} or r.name ilike $${values.length} or r.code ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query(
      `select count(*)::int as total from sales_orders o left join retailers r on r.id = o.retailer_id where ${where}`,
      values,
    );
    const rows = await client.query(
      `select o.id, o.order_no, o.order_date, o.status, o.total::text, o.credit_status,
              r.name as retailer_name, o.created_at
       from sales_orders o left join retailers r on r.id = o.retailer_id
       where ${where}
       order by o.created_at desc, o.order_no desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        orderNo: row.order_no,
        orderDate: row.order_date,
        retailerName: row.retailer_name ?? '—',
        status: row.status,
        creditStatus: row.credit_status ?? '—',
        total: Number(row.total ?? 0),
      })),
      count.rows[0]?.total ?? 0,
      q,
    );
  });
}
