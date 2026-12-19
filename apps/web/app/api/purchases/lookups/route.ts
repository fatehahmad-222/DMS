import { denyPermission, tenantApi } from '@/lib/api-helpers';

export async function GET() {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:view', 'purchase:manage']);
    if (denied) return denied;

    const [branches, suppliers, warehouses, products, companies, purchaseOrders, grns] = await Promise.all([
      client.query(
        'select id, code, name from branches where tenant_id = $1 and deleted_at is null order by name asc',
        [tenantId],
      ),
      client.query(
        "select id, code, name from suppliers where tenant_id = $1 and deleted_at is null and status = 'active' order by name asc",
        [tenantId],
      ),
      client.query(
        'select id, code, name, branch_id from warehouses where tenant_id = $1 and deleted_at is null order by name asc',
        [tenantId],
      ),
      client.query(
        `select p.id, p.code, p.name, p.pack_size, p.base_uom, p.purchase_price, p.trade_price,
                p.tax_group_id, coalesce(tg.rate, 0) as tax_rate
         from products p
         left join tax_groups tg on tg.id = p.tax_group_id
         where p.tenant_id = $1 and p.deleted_at is null order by p.name asc`,
        [tenantId],
      ),
      client.query(
        'select id, code, name from companies where tenant_id = $1 and deleted_at is null order by name asc',
        [tenantId],
      ),
      client.query(
        `select id, po_no, supplier_id, warehouse_id, branch_id
         from purchase_orders where tenant_id = $1 and status in ('draft','approved','partially_received')
         order by created_at desc limit 200`,
        [tenantId],
      ),
      client.query(
        `select id, grn_no, supplier_id, branch_id
         from grns where tenant_id = $1 and status in ('draft','posted')
         order by created_at desc limit 200`,
        [tenantId],
      ),
    ]);

    return Response.json({
      data: {
        branches: branches.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
        suppliers: suppliers.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
        warehouses: warehouses.rows.map((row: any) => ({
          id: row.id, code: row.code, name: row.name, branchId: row.branch_id,
        })),
        companies: companies.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
        purchaseOrders: purchaseOrders.rows.map((row: any) => ({
          id: row.id, poNo: row.po_no, supplierId: row.supplier_id ?? '',
          warehouseId: row.warehouse_id ?? '', branchId: row.branch_id,
        })),
        grns: grns.rows.map((row: any) => ({
          id: row.id, grnNo: row.grn_no, supplierId: row.supplier_id ?? '', branchId: row.branch_id,
        })),
        products: products.rows.map((row: any) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          packSize: Number(row.pack_size ?? 1),
          uom: row.base_uom ?? 'PCS',
          purchasePrice: Number(row.purchase_price ?? 0),
          tradePrice: Number(row.trade_price ?? 0),
          taxGroupId: row.tax_group_id ?? null,
          taxRate: Number(row.tax_rate ?? 0),
        })),
      },
    });
  });
}
