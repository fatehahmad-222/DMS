import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

const lineSchema = z.object({
  productId: z.string().uuid(),
  qty: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative(),
  discountPct: z.coerce.number().nonnegative().max(100).default(0),
  taxRate: z.coerce.number().nonnegative().default(0),
});

const invoiceBodySchema = z.object({
  retailerId: z.string().uuid(),
  branchId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  routeId: z.string().uuid().optional().nullable(),
  salesmanStaffId: z.string().uuid().optional().nullable(),
  priceListId: z.string().uuid().optional().nullable(),
  invoiceDate: z.coerce.date(),
  dueDate: z.coerce.date().optional().nullable(),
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
      const body = invoiceBodySchema.parse(await request.json());

      const retailerResult = await client.query<{ id: string; balance: string; credit_limit: string; credit_days: number }>(
        'select id, balance, credit_limit, credit_days from retailers where id = $1 and tenant_id = $2 and deleted_at is null',
        [body.retailerId, tenantId],
      );
      const retailer = retailerResult.rows[0];
      if (!retailer) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Retailer not found' } }, { status: 404 });
      }

      let subtotal = 0;
      let taxAmount = 0;
      const lines: Array<{ productId: string; qty: number; unitPrice: number; discountPct: number; taxRate: number; discountAmount: number; taxAmount: number; lineTotal: number }> = [];
      for (const line of body.lines) {
        const productResult = await client.query<{ id: string; trade_price: number; tax_group_id: string | null }>(
          'select id, trade_price, tax_group_id from products where id = $1 and tenant_id = $2 and deleted_at is null',
          [line.productId, tenantId],
        );
        const product = productResult.rows[0];
        if (!product) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Product not found' } }, { status: 404 });
        }
        const unitPrice = line.unitPrice > 0 ? line.unitPrice : product.trade_price;
        const taxRate = line.taxRate > 0 ? line.taxRate : 0;
        const discountAmount = Math.round((unitPrice * line.qty * line.discountPct) / 100 * 10000) / 10000;
        const taxable = unitPrice * line.qty - discountAmount;
        const lineTax = Math.round((taxable * taxRate) / 100 * 10000) / 10000;
        const lineTotal = taxable + lineTax;
        subtotal += lineTotal - lineTax;
        taxAmount += lineTax;
        lines.push({ productId: line.productId, qty: line.qty, unitPrice, discountPct: line.discountPct, taxRate, discountAmount, taxAmount: lineTax, lineTotal });
      }
      const total = subtotal + taxAmount;

      const branchResult = await client.query<{ id: string }>(
        'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [body.branchId, tenantId],
      );
      const branch = branchResult.rows[0];
      if (!branch) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Branch not found' } }, { status: 404 });
      }

      const warehouseResult = await client.query<{ id: string }>(
        'select id from warehouses where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [body.warehouseId, tenantId],
      );
      const warehouse = warehouseResult.rows[0];
      if (!warehouse) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Warehouse not found' } }, { status: 404 });
      }

      const invoiceResult = await client.query<{ id: string; invoice_no: string | null }>(
        `insert into invoices (tenant_id, branch_id, warehouse_id, retailer_id, route_id, salesman_staff_id,
             price_list_id, invoice_date, due_date, status, delivery_status, source, subtotal, discount_amount,
             scheme_discount, tax_amount, freight_amount, total, paid_amount, credit_note_amount, balance,
             notes, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft','pending','office',$10,$11,$12,$13,0,$14,0,0,$14,$15,$16)
         returning id, invoice_no`,
        [
          tenantId, branch.id, warehouse.id, body.retailerId, body.routeId ?? null, body.salesmanStaffId ?? null,
          body.priceListId ?? null, body.invoiceDate, body.dueDate ?? null, subtotal, 0, 0, taxAmount,
          total, body.notes ?? null, user.id, user.id,
        ],
      );
      const invoice = invoiceResult.rows[0];

      const invoiceNo = invoice.invoice_no ?? `INV-${String(new Date(body.invoiceDate).getFullYear()).slice(2)}-${String(invoice.id).slice(0, 8)}`;
      await client.query('update invoices set invoice_no = $1 where id = $2', [invoiceNo, invoice.id]);

      for (const line of lines) {
        await client.query(
          `insert into invoice_lines (tenant_id, invoice_id, product_id, uom, qty, qty_base, unit_price,
               discount_pct, discount_amount, scheme_discount, tax_rate, tax_amount, line_total, cost_price, cost_total)
           values ($1,$2,$3,'PCS',$4,$4,$5,$6,$7,0,$8,$9,$10,0,0)`,
          [tenantId, invoice.id, line.productId, line.qty, line.unitPrice, line.discountPct, line.discountAmount, line.taxRate, line.taxAmount, line.lineTotal],
        );
      }

      return Response.json({ data: { id: invoice.id, invoiceNo, total } });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: e.message ?? 'Internal server error' } }, { status: 500 });
  }
}
