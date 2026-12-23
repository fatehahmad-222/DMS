import { z } from 'zod';
import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { nextDocumentNumber } from '@/lib/doc-number';

const schema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.coerce.number().positive() })).min(1),
  notes: z.string().trim().optional().nullable(),
});

export async function GET(request: Request) {
  const q = parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client, { tenantId, permissions, userId }) => {
    const denied = denyPermission(permissions, 'portal:order');
    if (denied) return denied;
    // map portal user to retailer
    const ru = await client.query(`select id, branch_id, route_id, default_warehouse_id, name from retailers where tenant_id=$1 and portal_user_id=$2 and deleted_at is null limit 1`, [tenantId, userId]);
    const retailer = ru.rows[0];
    if (!retailer) return Response.json({ error: { code: 'FORBIDDEN', message: 'Portal retailer account not linked' } }, { status: 403 });
    const values:any[]=[tenantId, retailer.id];
    const where='o.tenant_id=$1 and o.retailer_id=$2';
    const count = await client.query(`select count(*)::int as total from sales_orders o where ${where}`, values);
    const rows = await client.query(`select o.id,o.order_no,o.order_date,o.status,o.total::text from sales_orders o where ${where} order by o.order_date desc, o.created_at desc limit $3 offset $4`, [...values, q.pageSize, q.offset]);
    return paginated(rows.rows.map((r:any)=>({id:r.id, orderNo:r.order_no, orderDate:r.order_date, status:r.status, creditStatus:'ok', total:Number(r.total??0)})), count.rows[0]?.total??0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, permissions, userId }) => {
    const denied = denyPermission(permissions, 'portal:order');
    if (denied) return denied;
    const body = schema.parse(await request.json());
    const ru = await client.query(`select id, branch_id, route_id, default_warehouse_id from retailers where tenant_id=$1 and portal_user_id=$2 and deleted_at is null limit 1`, [tenantId, userId]);
    const retailer = ru.rows[0];
    if (!retailer) return Response.json({ error: { code: 'FORBIDDEN', message: 'Portal retailer account not linked' } }, { status: 403 });
    if (!retailer.branch_id) return Response.json({ error: { code: 'VALIDATION_ERROR', message: 'Retailer has no branch assigned' } }, { status: 400 });
    const ids = body.items.map(i=>i.productId);
    const products = await client.query(`select id, trade_price::text from products where tenant_id=$1 and id = any($2::uuid[]) and status='active' and deleted_at is null`, [tenantId, ids]);
    const byId=new Map(products.rows.map((p:any)=>[p.id,p]));
    for(const it of body.items) if(!byId.has(it.productId)) return Response.json({error:{code:'NOT_FOUND',message:'Product not found'}},{status:404});
    let total=0; const lines=body.items.map(it=>{ const price=Number((byId.get(it.productId) as any).trade_price??0); const lineTotal=Number((price*it.qty).toFixed(4)); total+=lineTotal; return {...it, price, lineTotal}; });
    const orderNo = await nextDocumentNumber(client, { tenantId, branchId: retailer.branch_id, docType:'order', prefix:'SO-', table:'sales_orders', column:'order_no' });
    const o = await client.query(`insert into sales_orders (tenant_id, branch_id, warehouse_id, retailer_id, route_id, order_date, status, subtotal, total, credit_status, order_no, source, notes, created_by, updated_by)
      values ($1,$2,$3,$4,$5,current_date,'submitted',$6,$6,'ok',$7,'portal',$8,$9,$9) returning id`, [tenantId, retailer.branch_id, retailer.default_warehouse_id ?? null, retailer.id, retailer.route_id ?? null, total, orderNo, body.notes ?? null, userId]);
    const orderId=o.rows[0].id;
    for(const l of lines){ await client.query(`insert into sales_order_lines (tenant_id, sales_order_id, product_id, uom, qty, qty_base, unit_price, discount_pct, discount_amount, scheme_discount, tax_rate, tax_amount, line_total) values ($1,$2,$3,'PCS',$4,$4,$5,0,0,0,0,0,$6)`, [tenantId,orderId,l.productId,l.qty,l.price,l.lineTotal]); }
    return Response.json({data:{id:orderId, orderNo, total}}, {status:201});
  });
}
