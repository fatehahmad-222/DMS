import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';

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
  warehouseId: z.string().uuid().optional().nullable(),
  routeId: z.string().uuid().optional().nullable(),
  salesmanStaffId: z.string().uuid().optional().nullable(),
  orderDate: z.coerce.date(),
  lines: z.array(lineSchema).min(1),
  notes: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    return withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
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

      const orderResult = await client.query<{ id: string; order_no: string | null }>(
        `insert into sales_orders (tenant_id, branch_id, warehouse_id, retailer_id, route_id, salesman_staff_id,
             order_date, status, subtotal, total, credit_status, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,'draft','draft',$7,$7,'ok',$8,$8)
         returning id, order_no`,
        [tenantId, branch.id, body.warehouseId ?? null, body.retailerId, body.routeId ?? null, body.salesmanStaffId ?? null, subtotal, user.id],
      );
      const order = orderResult.rows[0];

      const orderNo = order.order_no ?? `ORD-${String(new Date(body.orderDate).getFullYear()).slice(2)}-${String(order.id).slice(0, 8)}`;
      await client.query('update sales_orders set order_no = $1 where id = $2', [orderNo, order.id]);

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
