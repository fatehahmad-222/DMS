import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { nextDocumentNumber } from '@/lib/doc-number';
import { validationError } from '@/lib/master-server';
import { computeSimpleLines, piSchema, requireProducts, requireRefs } from '@/lib/purchases-server';

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:view', 'accounting:view']);
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['pi.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(pi.invoice_no ilike $${values.length} or pi.supplier_invoice_no ilike $${values.length} or su.name ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from purchase_invoices pi left join suppliers su on su.id = pi.supplier_id where ${where}`,
      values,
    );
    const rows = await client.query(
      `select pi.id, pi.invoice_no, pi.supplier_invoice_no, pi.invoice_date, pi.due_date, pi.status,
              pi.total::text, pi.balance::text, su.name as supplier_name
       from purchase_invoices pi
       left join suppliers su on su.id = pi.supplier_id
       where ${where}
       order by pi.created_at desc, pi.invoice_no desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        invoiceNo: row.invoice_no,
        supplierInvoiceNo: row.supplier_invoice_no ?? '—',
        invoiceDate: row.invoice_date,
        dueDate: row.due_date,
        status: row.status,
        supplierName: row.supplier_name ?? '—',
        total: Number(row.total ?? 0),
        balance: Number(row.balance ?? 0),
      })),
      count.rows[0]?.total ?? 0,
      q,
    );
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:manage', 'accounting:manage']);
    if (denied) return denied;
    try {
      const body = piSchema.parse(await request.json());
      const missing = await requireRefs(client, tenantId, body);
      if (missing) return missing;
      const productMissing = await requireProducts(client, body.lines.map((line) => line.productId), tenantId);
      if (productMissing) return productMissing;

      const { lines, subtotal, taxAmount } = computeSimpleLines(body.lines);
      const freight = body.freightAmount ?? 0;
      const total = Math.round((subtotal + taxAmount + freight) * 10000) / 10000;

      const invoiceNo = await nextDocumentNumber(client, {
        tenantId,
        branchId: body.branchId,
        docType: 'purchase_invoice',
        prefix: 'PI-',
        table: 'purchase_invoices',
        column: 'invoice_no',
      });

      const result = await client.query<{ id: string }>(
        `insert into purchase_invoices (tenant_id, branch_id, company_id, supplier_id, grn_id,
             invoice_no, supplier_invoice_no, invoice_date, due_date, status, subtotal, tax_amount,
             freight_amount, total, paid_amount, balance, notes, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10,$11,$12,$13,0,0,$14,$15,$15)
         returning id`,
        [
          tenantId, body.branchId, body.companyId ?? null, body.supplierId, body.grnId ?? null,
          invoiceNo, body.supplierInvoiceNo ?? null, body.invoiceDate, body.dueDate ?? null,
          subtotal, taxAmount, freight, total, body.notes ?? null, userId,
        ],
      );
      const invoice = result.rows[0];
      for (const line of lines) {
        await client.query(
          `insert into purchase_invoice_lines (tenant_id, purchase_invoice_id, product_id, qty, unit_cost,
               tax_rate, tax_amount, line_total)
           values ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [tenantId, invoice.id, line.productId, line.qty, line.unitCost, line.taxRate, line.taxAmount, line.lineTotal],
        );
      }
      return Response.json({ data: { id: invoice.id, invoiceNo, total } }, { status: 201 });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
