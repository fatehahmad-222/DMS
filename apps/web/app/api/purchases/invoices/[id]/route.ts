import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { dateOnly, notFound, validationError } from '@/lib/master-server';
import { computeSimpleLines, mapDocumentLine, piSchema, requireProducts, requireRefs } from '@/lib/purchases-server';

const idSchema = z.string().uuid();

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:view', 'accounting:view']);
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Purchase invoice not found');
    const result = await client.query(
      `select pi.id, pi.invoice_no, pi.branch_id, pi.company_id, pi.supplier_id, pi.grn_id,
              pi.supplier_invoice_no, pi.invoice_date, pi.due_date, pi.status,
              pi.subtotal::text, pi.tax_amount::text, pi.freight_amount::text, pi.total::text,
              pi.paid_amount::text, pi.balance::text, pi.notes, pi.posted_at,
              su.name as supplier_name, co.name as company_name, b.name as branch_name, g.grn_no
       from purchase_invoices pi
       left join suppliers su on su.id = pi.supplier_id
       left join companies co on co.id = pi.company_id
       left join branches b on b.id = pi.branch_id
       left join grns g on g.id = pi.grn_id
       where pi.id = $1 and pi.tenant_id = $2
       limit 1`,
      [id, tenantId],
    );
    const row = result.rows[0];
    if (!row) return notFound('Purchase invoice not found');
    const lines = await client.query(
      `select pil.id, pil.product_id, pil.qty::text, pil.unit_cost::text, pil.tax_rate::text,
              pil.tax_amount::text, pil.line_total::text, p.code as product_code, p.name as product_name
       from purchase_invoice_lines pil
       left join products p on p.id = pil.product_id
       where pil.purchase_invoice_id = $1 and pil.tenant_id = $2
       order by pil.created_at asc`,
      [id, tenantId],
    );
    return Response.json({
      data: {
        id: row.id,
        invoiceNo: row.invoice_no,
        branchId: row.branch_id,
        companyId: row.company_id ?? '',
        supplierId: row.supplier_id ?? '',
        grnId: row.grn_id ?? '',
        grnNo: row.grn_no ?? '',
        supplierInvoiceNo: row.supplier_invoice_no ?? '',
        invoiceDate: dateOnly(row.invoice_date),
        dueDate: dateOnly(row.due_date),
        status: row.status,
        subtotal: Number(row.subtotal ?? 0),
        taxAmount: Number(row.tax_amount ?? 0),
        freightAmount: Number(row.freight_amount ?? 0),
        total: Number(row.total ?? 0),
        paidAmount: Number(row.paid_amount ?? 0),
        balance: Number(row.balance ?? 0),
        notes: row.notes ?? '',
        supplierName: row.supplier_name ?? '',
        companyName: row.company_name ?? '',
        branchName: row.branch_name ?? '',
        lines: lines.rows.map(mapDocumentLine),
      },
    });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:manage', 'accounting:manage']);
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Purchase invoice not found');
    try {
      const existing = await client.query<{ status: string }>(
        'select status from purchase_invoices where id = $1 and tenant_id = $2 for update',
        [id, tenantId],
      );
      if (!existing.rows[0]) return notFound('Purchase invoice not found');
      if (existing.rows[0].status !== 'draft') {
        return Response.json(
          { error: { code: 'CONFLICT', message: 'Only draft purchase invoices can be edited' } },
          { status: 409 },
        );
      }
      const body = piSchema.parse(await request.json());
      const missing = await requireRefs(client, tenantId, body);
      if (missing) return missing;
      const productMissing = await requireProducts(client, body.lines.map((line) => line.productId), tenantId);
      if (productMissing) return productMissing;

      const { lines, subtotal, taxAmount } = computeSimpleLines(body.lines);
      const freight = body.freightAmount ?? 0;
      const total = Math.round((subtotal + taxAmount + freight) * 10000) / 10000;

      await client.query(
        `update purchase_invoices
         set branch_id = $1, company_id = $2, supplier_id = $3, grn_id = $4,
             supplier_invoice_no = $5, invoice_date = $6, due_date = $7, subtotal = $8,
             tax_amount = $9, freight_amount = $10, total = $11, notes = $12,
             updated_by = $13, updated_at = now()
         where id = $14 and tenant_id = $15`,
        [
          body.branchId, body.companyId ?? null, body.supplierId, body.grnId ?? null,
          body.supplierInvoiceNo ?? null, body.invoiceDate, body.dueDate ?? null, subtotal,
          taxAmount, freight, total, body.notes ?? null, userId, id, tenantId,
        ],
      );
      await client.query(
        'delete from purchase_invoice_lines where purchase_invoice_id = $1 and tenant_id = $2',
        [id, tenantId],
      );
      for (const line of lines) {
        await client.query(
          `insert into purchase_invoice_lines (tenant_id, purchase_invoice_id, product_id, qty, unit_cost,
               tax_rate, tax_amount, line_total)
           values ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [tenantId, id, line.productId, line.qty, line.unitCost, line.taxRate, line.taxAmount, line.lineTotal],
        );
      }
      return Response.json({ data: { id, total } });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:manage', 'accounting:manage']);
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Purchase invoice not found');
    const existing = await client.query<{ status: string }>(
      'select status from purchase_invoices where id = $1 and tenant_id = $2 for update',
      [id, tenantId],
    );
    if (!existing.rows[0]) return notFound('Purchase invoice not found');
    if (existing.rows[0].status !== 'draft') {
      return Response.json(
        { error: { code: 'CONFLICT', message: 'Only draft purchase invoices can be deleted' } },
        { status: 409 },
      );
    }
    await client.query('delete from purchase_invoices where id = $1 and tenant_id = $2', [id, tenantId]);
    return Response.json({ data: { id } });
  });
}
