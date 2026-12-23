import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
export async function GET(request: Request){
  const q=parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'portal:order'); if(denied) return denied;
    const values:any[]=[tenantId];
    const conditions=["p.tenant_id=$1","p.deleted_at is null","p.status='active'"];
    if(q.search){ values.push(`%${q.search}%`); conditions.push(`(p.name ilike $${values.length} or p.code ilike $${values.length})`); }
    const where=conditions.join(' and ');
    const count=await client.query(`select count(*)::int as total from products p where ${where}`, values);
    const rows=await client.query(`select p.id,p.code,p.name,p.pack_size,p.trade_price::text,p.mrp::text,p.status,c.name as category_name
      from products p left join categories c on c.id=p.category_id where ${where} order by p.name asc limit $${values.length+1} offset $${values.length+2}`, [...values,q.pageSize,q.offset]);
    return paginated(rows.rows.map((r:any)=>({id:r.id,code:r.code,name:r.name,categoryName:r.category_name??'-',packSize:Number(r.pack_size??1),tradePrice:Number(r.trade_price??0),mrp:Number(r.mrp??0),status:r.status})), count.rows[0]?.total??0, q);
  });
}
