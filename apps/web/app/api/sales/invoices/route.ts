import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';
import { z } from 'zod';
import { nextDocumentNumber } from '@/lib/doc-number';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
const optionalDate = z.preprocess(emptyToNull, z.coerce.date().nullable().optional());
const optionalText = z.preprocess(emptyToNull, z.string().nullable().optional());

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
  routeId: optionalUuid,
  salesmanStaffId: optionalUuid,
  priceListId: optionalUuid,
  invoiceDate: z.coerce.date(),
  dueDate: optionalDate,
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

      const invoiceNo = await nextDocumentNumber(client, {
        tenantId,
        branchId: branch.id,
        docType: 'invoice',
        prefix: 'INV-',
        table: 'invoices',
        column: 'invoice_no',
      });

      const invoiceResult = await client.query<{ id: string }>(
        `insert into invoices (tenant_id, branch_id, warehouse_id, retailer_id, route_id, salesman_staff_id,
             price_list_id, invoice_date, due_date, status, delivery_status, source, subtotal, discount_amount,
             scheme_discount, tax_amount, freight_amount, total, paid_amount, credit_note_amount, balance,
             notes, invoice_no, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft','pending','office',$10,0,0,$11,0,$12,0,0,$12,$13,$14,$15,$15)
         returning id`,
        [
          tenantId, branch.id, warehouse.id, body.retailerId, body.routeId ?? null, body.salesmanStaffId ?? null,
          body.priceListId ?? null, body.invoiceDate, body.dueDate ?? null, subtotal, taxAmount,
          total, body.notes ?? null, invoiceNo, user.id,
        ],
      );
      const invoice = invoiceResult.rows[0];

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

export async function GET(request: Request) {
  const { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } = await import('@/lib/api-helpers');
  const q = parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'sale:view');
    if (denied) return denied;
    const values: unknown[] = [tenantId];
    const conditions = ['i.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(i.invoice_no ilike $${values.length} or r.name ilike $${values.length} or r.code ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query(
      `select count(*)::int as total from invoices i left join retailers r on r.id = i.retailer_id where ${where}`,
      values,
    );
    const rows = await client.query(
      `select i.id, i.invoice_no, i.invoice_date, i.due_date, i.status, i.delivery_status,
              i.total::text, i.paid_amount::text, i.balance::text, r.name as retailer_name
       from invoices i left join retailers r on r.id = i.retailer_id
       where ${where}
       order by i.invoice_date desc, i.invoice_no desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        invoiceNo: row.invoice_no,
        invoiceDate: row.invoice_date,
        dueDate: row.due_date,
        retailerName: row.retailer_name ?? '—',
        status: row.status,
        deliveryStatus: row.delivery_status ?? '—',
        total: Number(row.total ?? 0),
        paidAmount: Number(row.paid_amount ?? 0),
        balance: Number(row.balance ?? 0),
      })),
      count.rows[0]?.total ?? 0,
      q,
    );
  });
}
