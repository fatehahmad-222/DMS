import { z } from 'zod';
import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const optUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
const optText = z.preprocess(emptyToNull, z.string().trim().nullable().optional());
const lineSchema = z.object({
  invoiceLineId: optUuid,
  productId: z.string().uuid(),
  batchId: optUuid,
  qty: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative().default(0),
  taxAmount: z.coerce.number().nonnegative().default(0),
  condition: z.enum(['good', 'damaged', 'expired']).default('good'),
});
const schema = z.object({
  branchId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  retailerId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  returnDate: z.coerce.date(),
  returnType: z.enum(['good', 'damaged', 'expired']).default('good'),
  reasonId: optUuid,
  notes: optText,
  lines: z.array(lineSchema).min(1),
});

export async function GET(request: Request) {
  const q = parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'sale:view');
    if (denied) return denied;
    const values: unknown[] = [tenantId];
    const conditions = ['sr.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(sr.return_no ilike $${values.length} or r.name ilike $${values.length} or i.invoice_no ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query(`select count(*)::int as total from sales_returns sr left join retailers r on r.id=sr.retailer_id left join invoices i on i.id=sr.invoice_id where ${where}`, values);
    const rows = await client.query(
      `select sr.id, sr.return_no, sr.return_date, sr.return_type, sr.status, sr.total::text, sr.notes,
              r.name as retailer_name, si.invoice_no
       from sales_returns sr
       left join retailers r on r.id = sr.retailer_id
       left join invoices si on si.id = sr.invoice_id
       where ${where}
       order by sr.return_date desc, sr.created_at desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(rows.rows.map((row: any) => ({
      id: row.id,
      returnNo: row.return_no,
      returnDate: row.return_date,
      retailerName: row.retailer_name ?? '-',
      invoiceNo: row.invoice_no ?? '-',
      returnType: row.return_type ?? '-',
      status: row.status,
      total: Number(row.total ?? 0),
    })), count.rows[0]?.total ?? 0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'sale:manage');
    if (denied) return denied;
    const body = schema.parse(await request.json());
    const [branch, wh, retailer, invoice] = await Promise.all([
      client.query('select id from branches where id=$1 and tenant_id=$2 and deleted_at is null limit 1', [body.branchId, tenantId]),
      client.query('select id from warehouses where id=$1 and tenant_id=$2 and deleted_at is null limit 1', [body.warehouseId, tenantId]),
      client.query('select id from retailers where id=$1 and tenant_id=$2 and deleted_at is null limit 1', [body.retailerId, tenantId]),
      client.query('select id, retailer_id from invoices where id=$1 and tenant_id=$2 limit 1', [body.invoiceId, tenantId]),
    ]);
    if (!branch.rows[0] || !wh.rows[0] || !retailer.rows[0] || !invoice.rows[0]) {
      return Response.json({ error: { code: 'NOT_FOUND', message: 'Branch, warehouse, retailer, or invoice not found' } }, { status: 404 });
    }
    if (invoice.rows[0].retailer_id !== body.retailerId) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: 'Invoice does not belong to selected retailer' } }, { status: 400 });
    }
    const products = await client.query('select id, trade_price::text from products where tenant_id=$1 and id = any($2::uuid[]) and deleted_at is null', [tenantId, body.lines.map((l:any)=>l.productId)]);
    const byId = new Map(products.rows.map((p:any)=>[p.id,p]));
    for (const l of body.lines) if (!byId.has(l.productId)) return Response.json({ error:{code:'NOT_FOUND', message:'Product not found'} }, { status:404 });
    const computed = body.lines.map((l:any) => {
      const price = l.unitPrice > 0 ? l.unitPrice : Number((byId.get(l.productId) as any).trade_price ?? 0);
      const lineTotal = Number((price * l.qty + (l.taxAmount ?? 0)).toFixed(4));
      return { ...l, unitPrice: price, lineTotal };
    });
    const subtotal = Number(computed.reduce((s:number,l:any)=>s + l.unitPrice*l.qty,0).toFixed(4));
    const taxAmount = Number(computed.reduce((s:number,l:any)=>s + (l.taxAmount ?? 0),0).toFixed(4));
    const total = Number(computed.reduce((s:number,l:any)=>s + l.lineTotal,0).toFixed(4));
    const n = await client.query(`select coalesce(max(substring(return_no from '([0-9]+)$')::int),0)+1 as next from sales_returns where tenant_id=$1`, [tenantId]);
    const returnNo = `SR-${String(n.rows[0]?.next ?? 1).padStart(5,'0')}`;
    const sr = await client.query(
      `insert into sales_returns (tenant_id, branch_id, warehouse_id, retailer_id, invoice_id, return_no, return_date, return_type, reason_id, status, subtotal, tax_amount, total, notes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10,$11,$12,$13,$14) returning id`,
      [tenantId, body.branchId, body.warehouseId, body.retailerId, body.invoiceId, returnNo, body.returnDate, body.returnType, body.reasonId ?? null, subtotal, taxAmount, total, body.notes ?? null, userId],
    );
    const id = sr.rows[0].id;
    for (const line of computed) {
      await client.query(
        `insert into sales_return_lines (tenant_id, sales_return_id, invoice_line_id, product_id, batch_id, qty, unit_price, tax_amount, line_total, condition)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [tenantId, id, line.invoiceLineId ?? null, line.productId, line.batchId ?? null, line.qty, line.unitPrice, line.taxAmount ?? 0, line.lineTotal, line.condition ?? body.returnType],
      );
    }
    await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'sales_return.created','sales_return',$3,$4::jsonb)`, [tenantId, userId, id, JSON.stringify({ returnNo, total })]);
    return Response.json({ data: { id, returnNo, total } }, { status: 201 });
  });
}
