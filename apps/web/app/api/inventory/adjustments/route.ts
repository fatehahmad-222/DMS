import { z } from 'zod';
import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const optUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
const optText = z.preprocess(emptyToNull, z.string().trim().nullable().optional());
const lineSchema = z.object({
  productId: z.string().uuid(),
  batchId: optUuid,
  qtyDelta: z.coerce.number().refine(v=>v!==0,'Qty delta cannot be zero'),
  unitCost: z.coerce.number().nonnegative().default(0),
  reasonId: optUuid,
});
const schema = z.object({
  branchId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  adjustmentDate: z.coerce.date(),
  adjustmentType: z.enum(['adjustment','damage','expiry','opening']).default('adjustment'),
  reasonId: optUuid,
  notes: optText,
  lines: z.array(lineSchema).min(1),
});

export async function GET(request: Request) {
  const q = parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'inventory:view');
    if (denied) return denied;
    const values: unknown[] = [tenantId];
    const conditions = ['sa.tenant_id = $1'];
    if (q.search) { values.push(`%${q.search}%`); conditions.push(`(sa.adjustment_no ilike $${values.length} or w.name ilike $${values.length} or sa.adjustment_type ilike $${values.length})`); }
    const where = conditions.join(' and ');
    const count = await client.query(`select count(*)::int as total from stock_adjustments sa left join warehouses w on w.id=sa.warehouse_id where ${where}`, values);
    const rows = await client.query(`select sa.id, sa.adjustment_no, sa.adjustment_date, sa.adjustment_type, sa.status, sa.total_value::text, w.name as warehouse_name
      from stock_adjustments sa left join warehouses w on w.id=sa.warehouse_id where ${where} order by sa.adjustment_date desc, sa.created_at desc limit $${values.length+1} offset $${values.length+2}`, [...values,q.pageSize,q.offset]);
    return paginated(rows.rows.map((r:any)=>({id:r.id, adjustmentNo:r.adjustment_no, adjustmentDate:r.adjustment_date, adjustmentType:r.adjustment_type, warehouseName:r.warehouse_name??'-', status:r.status, totalValue:Number(r.total_value??0)})), count.rows[0]?.total??0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'inventory:manage');
    if (denied) return denied;
    const body = schema.parse(await request.json());
    const [branch, wh] = await Promise.all([
      client.query('select id from branches where id=$1 and tenant_id=$2 and deleted_at is null limit 1',[body.branchId,tenantId]),
      client.query('select id from warehouses where id=$1 and tenant_id=$2 and deleted_at is null limit 1',[body.warehouseId,tenantId]),
    ]);
    if(!branch.rows[0]||!wh.rows[0]) return Response.json({error:{code:'NOT_FOUND',message:'Branch or warehouse not found'}},{status:404});
    const products = await client.query('select id from products where tenant_id=$1 and id = any($2::uuid[]) and deleted_at is null',[tenantId, body.lines.map(l=>l.productId)]);
    const set = new Set(products.rows.map((p:any)=>p.id));
    for(const l of body.lines) if(!set.has(l.productId)) return Response.json({error:{code:'NOT_FOUND',message:'Product not found'}},{status:404});
    const totalValue = Number(body.lines.reduce((s,l)=>s + Math.abs(Number(l.qtyDelta))*Number(l.unitCost||0),0).toFixed(4));
    const n = await client.query(`select coalesce(max(substring(adjustment_no from '([0-9]+)$')::int),0)+1 as next from stock_adjustments where tenant_id=$1`,[tenantId]);
    const adjustmentNo = `ADJ-${String(n.rows[0]?.next ?? 1).padStart(5,'0')}`;
    const ins = await client.query(`insert into stock_adjustments (tenant_id, branch_id, warehouse_id, adjustment_no, adjustment_date, adjustment_type, reason_id, status, total_value, notes, created_by)
      values ($1,$2,$3,$4,$5,$6,$7,'draft',$8,$9,$10) returning id`, [tenantId, body.branchId, body.warehouseId, adjustmentNo, body.adjustmentDate, body.adjustmentType, body.reasonId??null, totalValue, body.notes??null, userId]);
    const id = ins.rows[0].id;
    for(const l of body.lines){ await client.query(`insert into stock_adjustment_lines (tenant_id, stock_adjustment_id, product_id, batch_id, qty_delta, unit_cost, reason_id) values ($1,$2,$3,$4,$5,$6,$7)`, [tenantId,id,l.productId,l.batchId??null,l.qtyDelta,l.unitCost??0,l.reasonId??body.reasonId??null]); }
    await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'stock_adjustment.created','stock_adjustment',$3,$4::jsonb)`, [tenantId,userId,id,JSON.stringify({adjustmentNo,totalValue})]);
    return Response.json({data:{id, adjustmentNo, totalValue}}, {status:201});
  });
}
