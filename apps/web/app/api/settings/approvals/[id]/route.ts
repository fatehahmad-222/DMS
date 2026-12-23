import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'approval:act'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Approval not found'}},{status:404});
    const r=await client.query(`select ar.id,ar.title,ar.entity_type,ar.entity_id,ar.status,ar.payload,ar.created_at,ar.requested_by,u.full_name as requested_by_name
      from approval_requests ar left join users u on u.id=ar.requested_by where ar.id=$1 and ar.tenant_id=$2 limit 1`,[id,tenantId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Approval not found'}},{status:404});
    return Response.json({data:{id:row.id,title:row.title,entityType:row.entity_type,entityId:row.entity_id,status:row.status,payload:row.payload,createdAt:row.created_at,requestedBy:row.requested_by,requestedByName:row.requested_by_name??'-'}});
  });
}
