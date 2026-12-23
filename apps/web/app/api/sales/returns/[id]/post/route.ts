import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

const idSchema = z.string().uuid();
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'sale:manage');
    if (denied) return denied;
    if (!idSchema.safeParse(id).success) return Response.json({ error: { code: 'NOT_FOUND', message: 'Return not found' } }, { status: 404 });

    await client.query('begin');
    try {
      const h = await client.query(`select * from sales_returns where id=$1 and tenant_id=$2 for update`, [id, tenantId]);
      const sr = h.rows[0];
      if (!sr) { await client.query('rollback'); return Response.json({ error: { code: 'NOT_FOUND', message: 'Return not found' } }, { status: 404 }); }
      if (sr.status !== 'draft' && sr.status !== 'approved') { await client.query('rollback'); return Response.json({ error: { code: 'CONFLICT', message: 'Only draft/approved returns can be posted' } }, { status: 409 }); }

      const lines = await client.query(`select * from sales_return_lines where sales_return_id=$1 and tenant_id=$2`, [id, tenantId]);
      for (const line of lines.rows) {
        // restock only good returns; damaged/expired still recorded as movement out of sellable? keep simple: add back for good
        if ((line.condition ?? sr.return_type) === 'good') {
          const bal = await client.query(`select id, qty::text, avg_cost::text from stock_balances where tenant_id=$1 and warehouse_id=$2 and product_id=$3 and ((batch_id is null and $4::uuid is null) or batch_id=$4::uuid) limit 1 for update`, [tenantId, sr.warehouse_id, line.product_id, line.batch_id]);
          if (bal.rows[0]) {
            const qty = Number(bal.rows[0].qty ?? 0) + Number(line.qty ?? 0);
            const avg = Number(bal.rows[0].avg_cost ?? 0);
            await client.query(`update stock_balances set qty=$2, updated_at=now() where id=$1`, [bal.rows[0].id, qty]);
          } else {
            await client.query(`insert into stock_balances (tenant_id, warehouse_id, product_id, batch_id, qty, reserved_qty, avg_cost) values ($1,$2,$3,$4,$5,0,$6)`, [tenantId, sr.warehouse_id, line.product_id, line.batch_id, line.qty, line.unit_price ?? 0]);
          }
        }
        await client.query(
          `insert into stock_movements (tenant_id, branch_id, warehouse_id, product_id, batch_id, movement_type, qty_base, unit_cost, value, ref_type, ref_id, movement_date, notes, created_by)
           values ($1,$2,$3,$4,$5,'sale_return',$6,$7,$8,'sales_return',$9,$10,$11,$12)`,
          [tenantId, sr.branch_id, sr.warehouse_id, line.product_id, line.batch_id, line.qty, line.unit_price ?? 0, Number(line.line_total ?? 0), id, sr.return_date, sr.notes ?? null, userId],
        );
      }

      // reverse AR
      await client.query(`update invoices set balance = greatest(0, balance - $2), updated_at=now() where id=$1 and tenant_id=$3`, [sr.invoice_id, sr.total, tenantId]);
      await client.query(`update retailers set balance = greatest(0, balance - $2), updated_at=now() where id=$1 and tenant_id=$3`, [sr.retailer_id, sr.total, tenantId]);

      await client.query(`update sales_returns set status='posted', posted_by=$2, posted_at=now(), updated_at=now() where id=$1`, [id, userId]);
      await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'sales_return.posted','sales_return',$3,$4::jsonb)`, [tenantId, userId, id, JSON.stringify({ status:'posted', total: sr.total })]);
      await client.query('commit');
      return Response.json({ data: { id, status: 'posted' } });
    } catch (e:any) {
      await client.query('rollback');
      return Response.json({ error: { code: 'INTERNAL_ERROR', message: e?.message ?? 'Failed to post return' } }, { status: 500 });
    }
  });
}
