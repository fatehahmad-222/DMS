import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { dateOnly, notFound } from '@/lib/master-server';
import { statusConflict } from '@/lib/purchases-server';

const round4 = (value: number) => Math.round(value * 10000) / 10000;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:manage', 'inventory:manage']);
    if (denied) return denied;
    if (!z.string().uuid().safeParse(id).success) return notFound('Goods receipt not found');

    const headerResult = await client.query<{
      id: string; branch_id: string; warehouse_id: string; grn_no: string;
      receipt_date: string; status: string; purchase_order_id: string | null; notes: string | null;
    }>(
      `select id, branch_id, warehouse_id, grn_no, receipt_date, status, purchase_order_id, notes
       from grns where id = $1 and tenant_id = $2 for update`,
      [id, tenantId],
    );
    const grn = headerResult.rows[0];
    if (!grn) return notFound('Goods receipt not found');
    if (grn.status !== 'draft') return statusConflict('This goods receipt is already posted');

    const linesResult = await client.query<{
      product_id: string; batch_no: string | null; mfg_date: string | null; expiry_date: string | null;
      qty_accepted: string; unit_cost: string; notes: string | null;
    }>(
      `select product_id, batch_no, mfg_date, expiry_date, qty_accepted, unit_cost, notes
       from grn_lines where grn_id = $1 and tenant_id = $2 order by created_at asc`,
      [id, tenantId],
    );

    for (const line of linesResult.rows) {
      const qty = Number(line.qty_accepted ?? 0);
      if (qty <= 0) continue;
      const unitCost = Number(line.unit_cost ?? 0);
      const batchNo = line.batch_no?.trim() || null;
      let batchId: string | null = null;

      if (batchNo) {
        const batchResult = await client.query<{ id: string }>(
          'select id from product_batches where tenant_id = $1 and product_id = $2 and batch_no = $3 for update',
          [tenantId, line.product_id, batchNo],
        );
        if (batchResult.rows[0]) {
          batchId = batchResult.rows[0].id;
        } else {
          const inserted = await client.query<{ id: string }>(
            `insert into product_batches (tenant_id, product_id, batch_no, mfg_date, expiry_date,
                 cost_price, status, created_by)
             values ($1,$2,$3,$4,$5,$6,'active',$7) returning id`,
            [tenantId, line.product_id, batchNo, line.mfg_date, line.expiry_date, unitCost, userId],
          );
          batchId = inserted.rows[0].id;
        }
      }

      const value = round4(qty * unitCost);
      await client.query(
        `insert into stock_movements (tenant_id, branch_id, warehouse_id, product_id, batch_id,
             movement_type, qty_base, unit_cost, value, ref_type, ref_id, movement_date, notes, created_by)
         values ($1,$2,$3,$4,$5,'purchase',$6,$7,$8,'grn',$9,$10,$11,$12)`,
        [
          tenantId, grn.branch_id, grn.warehouse_id, line.product_id, batchId, qty, unitCost,
          value, grn.id, dateOnly(grn.receipt_date), line.notes ?? grn.notes ?? null, userId,
        ],
      );

      const balanceResult = await client.query<{ id: string; qty: string; avg_cost: string }>(
        `select id, qty::text, avg_cost::text from stock_balances
         where tenant_id = $1 and warehouse_id = $2 and product_id = $3
           and (batch_id = $4 or (batch_id is null and $4::uuid is null))
         for update`,
        [tenantId, grn.warehouse_id, line.product_id, batchId],
      );
      const balance = balanceResult.rows[0];
      if (balance) {
        const oldQty = Number(balance.qty ?? 0);
        const oldCost = Number(balance.avg_cost ?? 0);
        const newQty = oldQty + qty;
        const newAvg = newQty > 0 ? round4((oldQty * oldCost + qty * unitCost) / newQty) : unitCost;
        await client.query(
          'update stock_balances set qty = $1, avg_cost = $2, updated_at = now() where id = $3',
          [newQty, newAvg, balance.id],
        );
      } else {
        await client.query(
          `insert into stock_balances (tenant_id, warehouse_id, product_id, batch_id, qty, avg_cost)
           values ($1,$2,$3,$4,$5,$6)`,
          [tenantId, grn.warehouse_id, line.product_id, batchId, qty, unitCost],
        );
      }

      if (grn.purchase_order_id) {
        await client.query(
          `update purchase_order_lines
           set received_qty = received_qty + $1, updated_at = now()
           where id = (
             select id from purchase_order_lines
             where purchase_order_id = $2 and product_id = $3 and tenant_id = $4
             order by created_at asc limit 1
           )`,
          [qty, grn.purchase_order_id, line.product_id, tenantId],
        );
      }
    }

    await client.query(
      `update grns set status = 'posted', posted_by = $1, posted_at = now(), updated_by = $1, updated_at = now()
       where id = $2 and tenant_id = $3`,
      [userId, id, tenantId],
    );

    if (grn.purchase_order_id) {
      const remaining = await client.query<{ count: number }>(
        `select count(*)::int as count from purchase_order_lines
         where purchase_order_id = $1 and tenant_id = $2 and received_qty < qty`,
        [grn.purchase_order_id, tenantId],
      );
      const status = (remaining.rows[0]?.count ?? 0) > 0 ? 'partially_received' : 'received';
      await client.query(
        `update purchase_orders set status = $1, updated_by = $2, updated_at = now()
         where id = $3 and tenant_id = $4 and status not in ('cancelled', 'received')`,
        [status, userId, grn.purchase_order_id, tenantId],
      );
    }

    return Response.json({ data: { id, status: 'posted' } });
  });
}
