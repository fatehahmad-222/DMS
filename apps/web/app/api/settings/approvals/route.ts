import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
export async function GET(request:Request){
  const q=parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'approval:act'); if(denied) return denied;
    const values:any[]=[tenantId]; const cond=['ar.tenant_id=$1'];
    if(q.search){ values.push(`%${q.search}%`); cond.push(`(ar.title ilike $${values.length} or ar.entity_type ilike $${values.length} or u.full_name ilike $${values.length})`); }
    const where=cond.join(' and ');
    const count=await client.query(`select count(*)::int as total from approval_requests ar left join users u on u.id=ar.requested_by where ${where}`, values);
    const rows=await client.query(`select ar.id,ar.title,ar.entity_type,ar.status,ar.created_at,u.full_name as requested_by_name from approval_requests ar left join users u on u.id=ar.requested_by where ${where} order by ar.created_at desc limit $${values.length+1} offset $${values.length+2}`, [...values,q.pageSize,q.offset]);
    return paginated(rows.rows.map((r:any)=>({id:r.id,title:r.title,entityType:r.entity_type,requestedByName:r.requested_by_name??'-',status:r.status,createdAt:r.created_at})), count.rows[0]?.total??0, q);
  });
}
