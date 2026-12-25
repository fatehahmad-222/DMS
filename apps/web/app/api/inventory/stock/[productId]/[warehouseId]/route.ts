import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

const uuid = z.string().uuid();

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ productId: string; warehouseId: string }> },
) {
  const { productId, warehouseId } = await params;
  if (!uuid.safeParse(productId).success || !uuid.safeParse(warehouseId).success) {
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Stock not found' } }, { status: 404 });
  }

  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'inventory:view');
    if (denied) return denied;

    const balance = await client.query(
      `select p.id as product_id, p.code as product_code, p.name as product_name,
              w.id as warehouse_id, w.name as warehouse_name, w.branch_id,
              b.name as branch_name,
              sum(sb.qty)::text as qty, sum(sb.reserved_qty)::text as reserved_qty,
              sum(sb.qty - sb.reserved_qty)::text as available,
              case when sum(sb.qty) > 0 then (sum(sb.qty * sb.avg_cost) / sum(sb.qty))::text else '0' end as avg_cost,
              sum(sb.qty * sb.avg_cost)::text as stock_value
       from stock_balances sb
       join products p on p.id = sb.product_id
       join warehouses w on w.id = sb.warehouse_id
       left join branches b on b.id = w.branch_id
       where sb.tenant_id = $1 and sb.product_id = $2 and sb.warehouse_id = $3
       group by p.id, p.code, p.name, w.id, w.name, w.branch_id, b.name
       limit 1`,
      [tenantId, productId, warehouseId],
    );
    const row = balance.rows[0];
    if (!row) {
      return Response.json({ error: { code: 'NOT_FOUND', message: 'Stock not found' } }, { status: 404 });
    }

    const movements = await client.query(
      `select sm.id, sm.movement_type, sm.qty_base::text, sm.unit_cost::text, sm.value::text,
              sm.movement_date, sm.ref_type, sm.notes, sm.created_at
       from stock_movements sm
       where sm.tenant_id = $1 and sm.product_id = $2 and sm.warehouse_id = $3
       order by sm.movement_date desc, sm.created_at desc
       limit 25`,
      [tenantId, productId, warehouseId],
    );

    return Response.json({
      data: {
        productId: row.product_id,
        productCode: row.product_code,
        productName: row.product_name,
        warehouseId: row.warehouse_id,
        warehouseName: row.warehouse_name,
        branchId: row.branch_id,
        branchName: row.branch_name ?? '—',
        qty: Number(row.qty ?? 0),
        reservedQty: Number(row.reserved_qty ?? 0),
        available: Number(row.available ?? 0),
        avgCost: Number(row.avg_cost ?? 0),
        stockValue: Number(row.stock_value ?? 0),
        movements: movements.rows.map((m: any) => ({
          id: m.id,
          movementType: m.movement_type,
          qtyBase: Number(m.qty_base ?? 0),
          unitCost: Number(m.unit_cost ?? 0),
          value: Number(m.value ?? 0),
          movementDate: m.movement_date,
          refType: m.ref_type ?? '—',
          notes: m.notes ?? '',
          createdAt: m.created_at,
        })),
      },
    });
  });
}
