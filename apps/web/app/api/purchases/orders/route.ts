import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { nextDocumentNumber } from '@/lib/doc-number';
import { validationError } from '@/lib/master-server';
import { computeSimpleLines, poSchema, requireProducts, requireRefs } from '@/lib/purchases-server';

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'purchase:view');
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['po.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(po.po_no ilike $${values.length} or su.name ilike $${values.length} or co.name ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from purchase_orders po
       left join suppliers su on su.id = po.supplier_id
       left join companies co on co.id = po.company_id
       where ${where}`,
      values,
    );
    const rows = await client.query(
      `select po.id, po.po_no, po.order_date, po.expected_date, po.status, po.total::text,
              su.name as supplier_name, co.name as company_name
       from purchase_orders po
       left join suppliers su on su.id = po.supplier_id
       left join companies co on co.id = po.company_id
       where ${where}
       order by po.created_at desc, po.po_no desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        poNo: row.po_no,
        orderDate: row.order_date,
        expectedDate: row.expected_date,
        status: row.status,
        supplierName: row.supplier_name ?? '—',
        companyName: row.company_name ?? '—',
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
      const body = poSchema.parse(await request.json());
      const missing = await requireRefs(client, tenantId, body);
      if (missing) return missing;
      const productMissing = await requireProducts(client, body.lines.map((line) => line.productId), tenantId);
      if (productMissing) return productMissing;

      const { lines, subtotal, taxAmount } = computeSimpleLines(body.lines);
      const freight = body.freightAmount ?? 0;
      const total = Math.round((subtotal + taxAmount + freight) * 10000) / 10000;

      const poNo = await nextDocumentNumber(client, {
        tenantId,
        branchId: body.branchId,
        docType: 'purchase_order',
        prefix: 'PO-',
        table: 'purchase_orders',
        column: 'po_no',
      });

      const result = await client.query<{ id: string }>(
        `insert into purchase_orders (tenant_id, branch_id, company_id, supplier_id, warehouse_id,
             po_no, order_date, expected_date, status, subtotal, tax_amount, freight_amount, total,
             notes, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9,$10,$11,$12,$13,$14,$14)
         returning id`,
        [
          tenantId, body.branchId, body.companyId ?? null, body.supplierId, body.warehouseId ?? null,
          poNo, body.orderDate, body.expectedDate ?? null, subtotal, taxAmount, freight, total,
          body.notes ?? null, userId,
        ],
      );
      const po = result.rows[0];
      for (const line of lines) {
        await client.query(
          `insert into purchase_order_lines (tenant_id, purchase_order_id, product_id, uom, qty, qty_base,
               unit_cost, tax_rate, tax_amount, line_total)
           values ($1,$2,$3,'PCS',$4,$4,$5,$6,$7,$8)`,
          [tenantId, po.id, line.productId, line.qty, line.unitCost, line.taxRate, line.taxAmount, line.lineTotal],
        );
      }
      return Response.json({ data: { id: po.id, poNo, total } }, { status: 201 });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
