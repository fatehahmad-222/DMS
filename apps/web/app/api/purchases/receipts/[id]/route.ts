import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { dateOnly, notFound, validationError } from '@/lib/master-server';
import {
  computeGrnLines,
  grnSchema,
  mapDocumentLine,
  requireProducts,
  requireRefs,
  statusConflict,
} from '@/lib/purchases-server';

const idSchema = z.string().uuid();

async function loadGrn(client: any, id: string, tenantId: string) {
  const result = await client.query(
    `select g.id, g.grn_no, g.branch_id, g.warehouse_id, g.company_id, g.supplier_id,
            g.purchase_order_id, g.receipt_date, g.supplier_invoice_no, g.supplier_invoice_date,
            g.status, g.subtotal::text, g.tax_amount::text, g.freight_amount::text, g.total::text,
            g.notes, g.posted_at, po.po_no, su.name as supplier_name, co.name as company_name,
            b.name as branch_name, w.name as warehouse_name
     from grns g
     left join purchase_orders po on po.id = g.purchase_order_id
     left join suppliers su on su.id = g.supplier_id
     left join companies co on co.id = g.company_id
     left join branches b on b.id = g.branch_id
     left join warehouses w on w.id = g.warehouse_id
     where g.id = $1 and g.tenant_id = $2
     limit 1`,
    [id, tenantId],
  );
  const row = result.rows[0];
  if (!row) return null;
  const lines = await client.query(
    `select gl.id, gl.product_id, gl.batch_no, gl.mfg_date, gl.expiry_date,
            gl.qty_received::text, gl.qty_accepted::text, gl.qty_short::text, gl.qty_damaged::text,
            gl.unit_cost::text, gl.tax_rate::text, gl.tax_amount::text, gl.line_total::text, gl.notes,
            p.code as product_code, p.name as product_name
     from grn_lines gl
     left join products p on p.id = gl.product_id
     where gl.grn_id = $1 and gl.tenant_id = $2
     order by gl.created_at asc`,
    [id, tenantId],
  );
  return {
    id: row.id,
    grnNo: row.grn_no,
    branchId: row.branch_id,
    warehouseId: row.warehouse_id,
    companyId: row.company_id ?? '',
    supplierId: row.supplier_id ?? '',
    purchaseOrderId: row.purchase_order_id ?? '',
    poNo: row.po_no ?? '',
    receiptDate: dateOnly(row.receipt_date),
    supplierInvoiceNo: row.supplier_invoice_no ?? '',
    supplierInvoiceDate: dateOnly(row.supplier_invoice_date),
    status: row.status,
    subtotal: Number(row.subtotal ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    freightAmount: Number(row.freight_amount ?? 0),
    total: Number(row.total ?? 0),
    notes: row.notes ?? '',
    supplierName: row.supplier_name ?? '',
    companyName: row.company_name ?? '',
    branchName: row.branch_name ?? '',
    warehouseName: row.warehouse_name ?? '',
    lines: lines.rows.map(mapDocumentLine),
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:view', 'inventory:view']);
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Goods receipt not found');
    const grn = await loadGrn(client, id, tenantId);
    if (!grn) return notFound('Goods receipt not found');
    return Response.json({ data: grn });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'purchase:manage');
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Goods receipt not found');
    try {
      const existing = await client.query<{ status: string }>(
        'select status from grns where id = $1 and tenant_id = $2 for update',
        [id, tenantId],
      );
      if (!existing.rows[0]) return notFound('Goods receipt not found');
      if (existing.rows[0].status !== 'draft') {
        return statusConflict('Only draft goods receipts can be edited');
      }
      const body = grnSchema.parse(await request.json());
      const missing = await requireRefs(client, tenantId, body);
      if (missing) return missing;
      const productMissing = await requireProducts(client, body.lines.map((line) => line.productId), tenantId);
      if (productMissing) return productMissing;

      const { lines, subtotal, taxAmount } = computeGrnLines(body.lines);
      if (lines.some((line) => line.accepted <= 0)) {
        return Response.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Damaged quantity must be less than received quantity' } },
          { status: 400 },
        );
      }
      const freight = body.freightAmount ?? 0;
      const total = Math.round((subtotal + taxAmount + freight) * 10000) / 10000;

      await client.query(
        `update grns
         set branch_id = $1, warehouse_id = $2, company_id = $3, supplier_id = $4,
             purchase_order_id = $5, receipt_date = $6, supplier_invoice_no = $7,
             supplier_invoice_date = $8, subtotal = $9, tax_amount = $10, total = $11,
             freight_amount = $12, notes = $13, updated_by = $14, updated_at = now()
         where id = $15 and tenant_id = $16`,
        [
          body.branchId, body.warehouseId, body.companyId ?? null, body.supplierId,
          body.purchaseOrderId ?? null, body.receiptDate, body.supplierInvoiceNo ?? null,
          body.supplierInvoiceDate ?? null, subtotal, taxAmount, total, freight,
          body.notes ?? null, userId, id, tenantId,
        ],
      );
      await client.query('delete from grn_lines where grn_id = $1 and tenant_id = $2', [id, tenantId]);
      for (const line of lines) {
        await client.query(
          `insert into grn_lines (tenant_id, grn_id, product_id, batch_no, mfg_date, expiry_date,
               qty_received, qty_accepted, qty_short, qty_damaged, unit_cost, tax_rate, tax_amount,
               line_total, notes)
           values ($1,$2,$3,$4,$5,$6,$7,$8,0,$9,$10,$11,$12,$13,$14)`,
          [
            tenantId, id, line.productId, line.batchNo ?? null, line.mfgDate ?? null, line.expiryDate ?? null,
            line.qty, line.accepted, line.qtyDamaged ?? 0, line.unitCost, line.taxRate, line.taxAmount,
            line.lineTotal, line.notes ?? null,
          ],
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
    const denied = denyPermission(permissions, 'purchase:manage');
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Goods receipt not found');
    const existing = await client.query<{ status: string }>(
      'select status from grns where id = $1 and tenant_id = $2 for update',
      [id, tenantId],
    );
    if (!existing.rows[0]) return notFound('Goods receipt not found');
    if (existing.rows[0].status !== 'draft') {
      return statusConflict('Only draft goods receipts can be deleted');
    }
    await client.query('delete from grns where id = $1 and tenant_id = $2', [id, tenantId]);
    return Response.json({ data: { id } });
  });
}
