import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { nextDocumentNumber } from '@/lib/doc-number';
import { validationError } from '@/lib/master-server';
import { computeGrnLines, grnSchema, requireProducts, requireRefs } from '@/lib/purchases-server';

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:view', 'inventory:view']);
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['g.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(g.grn_no ilike $${values.length} or su.name ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from grns g left join suppliers su on su.id = g.supplier_id where ${where}`,
      values,
    );
    const rows = await client.query(
      `select g.id, g.grn_no, g.receipt_date, g.status, g.total::text, g.supplier_invoice_no,
              su.name as supplier_name, co.name as company_name, w.name as warehouse_name
       from grns g
       left join suppliers su on su.id = g.supplier_id
       left join companies co on co.id = g.company_id
       left join warehouses w on w.id = g.warehouse_id
       where ${where}
       order by g.created_at desc, g.grn_no desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        grnNo: row.grn_no,
        receiptDate: row.receipt_date,
        status: row.status,
        supplierInvoiceNo: row.supplier_invoice_no ?? '—',
        supplierName: row.supplier_name ?? '—',
        companyName: row.company_name ?? '—',
        warehouseName: row.warehouse_name ?? '—',
        total: Number(row.total ?? 0),
      })),
      count.rows[0]?.total ?? 0,
      q,
    );
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'purchase:manage');
    if (denied) return denied;
    try {
      const body = grnSchema.parse(await request.json());
      const missing = await requireRefs(client, tenantId, body);
      if (missing) return missing;
      if (body.purchaseOrderId) {
        const po = await client.query(
          'select id from purchase_orders where id = $1 and tenant_id = $2',
          [body.purchaseOrderId, tenantId],
        );
        if (!po.rows[0]) return Response.json({ error: { code: 'NOT_FOUND', message: 'Purchase order not found' } }, { status: 404 });
      }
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

      const grnNo = await nextDocumentNumber(client, {
        tenantId,
        branchId: body.branchId,
        docType: 'grn',
        prefix: 'GRN-',
        table: 'grns',
        column: 'grn_no',
      });

      const result = await client.query<{ id: string }>(
        `insert into grns (tenant_id, branch_id, warehouse_id, company_id, supplier_id, purchase_order_id,
             grn_no, receipt_date, supplier_invoice_no, supplier_invoice_date, status,
             subtotal, tax_amount, total, freight_amount, notes, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'draft',$11,$12,$13,$14,$15,$16,$16)
         returning id`,
        [
          tenantId, body.branchId, body.warehouseId, body.companyId ?? null, body.supplierId,
          body.purchaseOrderId ?? null, grnNo, body.receiptDate, body.supplierInvoiceNo ?? null,
          body.supplierInvoiceDate ?? null, subtotal, taxAmount, total, freight, body.notes ?? null, userId,
        ],
      );
      const grn = result.rows[0];
      for (const line of lines) {
        await client.query(
          `insert into grn_lines (tenant_id, grn_id, product_id, batch_no, mfg_date, expiry_date,
               qty_received, qty_accepted, qty_short, qty_damaged, unit_cost, tax_rate, tax_amount,
               line_total, notes)
           values ($1,$2,$3,$4,$5,$6,$7,$8,0,$9,$10,$11,$12,$13,$14)`,
          [
            tenantId, grn.id, line.productId, line.batchNo ?? null, line.mfgDate ?? null, line.expiryDate ?? null,
            line.qty, line.accepted, line.qtyDamaged ?? 0, line.unitCost, line.taxRate, line.taxAmount,
            line.lineTotal, line.notes ?? null,
          ],
        );
      }
      return Response.json({ data: { id: grn.id, grnNo, total } }, { status: 201 });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
