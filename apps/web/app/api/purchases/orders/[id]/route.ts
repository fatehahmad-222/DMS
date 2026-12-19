import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { dateOnly, notFound, validationError } from '@/lib/master-server';
import {
  computeSimpleLines,
  mapDocumentLine,
  poSchema,
  requireProducts,
  requireRefs,
  statusConflict,
} from '@/lib/purchases-server';

const idSchema = z.string().uuid();

async function loadPurchaseOrder(client: any, id: string, tenantId: string) {
  const result = await client.query(
    `select po.id, po.po_no, po.branch_id, po.company_id, po.supplier_id, po.warehouse_id,
            po.order_date, po.expected_date, po.status, po.subtotal::text, po.tax_amount::text,
            po.freight_amount::text, po.total::text, po.notes, po.approved_at, po.created_at,
            su.name as supplier_name, co.name as company_name, b.name as branch_name,
            w.name as warehouse_name
     from purchase_orders po
     left join suppliers su on su.id = po.supplier_id
     left join companies co on co.id = po.company_id
     left join branches b on b.id = po.branch_id
     left join warehouses w on w.id = po.warehouse_id
     where po.id = $1 and po.tenant_id = $2
     limit 1`,
    [id, tenantId],
  );
  const row = result.rows[0];
  if (!row) return null;
  const lines = await client.query(
    `select pol.id, pol.product_id, pol.uom, pol.qty::text, pol.received_qty::text,
            pol.unit_cost::text, pol.tax_rate::text, pol.tax_amount::text, pol.line_total::text,
            p.code as product_code, p.name as product_name
     from purchase_order_lines pol
     left join products p on p.id = pol.product_id
     where pol.purchase_order_id = $1 and pol.tenant_id = $2
     order by pol.created_at asc`,
    [id, tenantId],
  );
  return {
    id: row.id,
    poNo: row.po_no,
    branchId: row.branch_id,
    companyId: row.company_id ?? '',
    supplierId: row.supplier_id ?? '',
    warehouseId: row.warehouse_id ?? '',
    orderDate: dateOnly(row.order_date),
    expectedDate: dateOnly(row.expected_date),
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
    const denied = denyPermission(permissions, 'purchase:view');
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Purchase order not found');
    const order = await loadPurchaseOrder(client, id, tenantId);
    if (!order) return notFound('Purchase order not found');
    return Response.json({ data: order });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'purchase:manage');
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Purchase order not found');
    try {
      const existing = await client.query<{ status: string }>(
        'select status from purchase_orders where id = $1 and tenant_id = $2 for update',
        [id, tenantId],
      );
      if (!existing.rows[0]) return notFound('Purchase order not found');
      if (existing.rows[0].status !== 'draft') {
        return statusConflict('Only draft purchase orders can be edited');
      }
      const body = poSchema.parse(await request.json());
      const missing = await requireRefs(client, tenantId, body);
      if (missing) return missing;
      const productMissing = await requireProducts(client, body.lines.map((line) => line.productId), tenantId);
      if (productMissing) return productMissing;

      const { lines, subtotal, taxAmount } = computeSimpleLines(body.lines);
      const freight = body.freightAmount ?? 0;
      const total = Math.round((subtotal + taxAmount + freight) * 10000) / 10000;

      await client.query(
        `update purchase_orders
         set branch_id = $1, company_id = $2, supplier_id = $3, warehouse_id = $4,
             order_date = $5, expected_date = $6, subtotal = $7, tax_amount = $8,
             freight_amount = $9, total = $10, notes = $11, updated_by = $12, updated_at = now()
         where id = $13 and tenant_id = $14`,
        [
          body.branchId, body.companyId ?? null, body.supplierId, body.warehouseId ?? null,
          body.orderDate, body.expectedDate ?? null, subtotal, taxAmount, freight, total,
          body.notes ?? null, userId, id, tenantId,
        ],
      );
      await client.query('delete from purchase_order_lines where purchase_order_id = $1 and tenant_id = $2', [id, tenantId]);
      for (const line of lines) {
        await client.query(
          `insert into purchase_order_lines (tenant_id, purchase_order_id, product_id, uom, qty, qty_base,
               unit_cost, tax_rate, tax_amount, line_total)
           values ($1,$2,$3,'PCS',$4,$4,$5,$6,$7,$8)`,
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
    const denied = denyPermission(permissions, 'purchase:manage');
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return notFound('Purchase order not found');
    const existing = await client.query<{ status: string }>(
      'select status from purchase_orders where id = $1 and tenant_id = $2 for update',
      [id, tenantId],
    );
    if (!existing.rows[0]) return notFound('Purchase order not found');
    if (existing.rows[0].status !== 'draft') {
      return statusConflict('Only draft purchase orders can be deleted');
    }
    await client.query('delete from purchase_orders where id = $1 and tenant_id = $2', [id, tenantId]);
    return Response.json({ data: { id } });
  });
}
