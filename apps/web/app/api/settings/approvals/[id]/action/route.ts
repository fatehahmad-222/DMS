import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
const schema=z.object({action:z.enum(['approve','reject']), note:z.string().trim().optional().nullable()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'approval:act'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Approval not found'}},{status:404});
    const body=schema.parse(await request.json());
    const cur=await client.query('select requested_by,status from approval_requests where id=$1 and tenant_id=$2 limit 1',[id,tenantId]);
    const row=cur.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Approval not found'}},{status:404});
    if(row.requested_by===userId) return Response.json({error:{code:'FORBIDDEN',message:'Requester cannot approve their own request'}},{status:403});
    if(row.status!=='pending') return Response.json({error:{code:'CONFLICT',message:'Request is already processed'}},{status:409});
    const status = body.action==='approve' ? 'approved' : 'rejected';
    await client.query(`update approval_requests set status=$3, decided_by=$4, decided_at=now(), decision_note=$5, updated_at=now() where id=$1 and tenant_id=$2`, [id,tenantId,status,userId,body.note??null]);
    await client.query(`insert into audit_logs (tenant_id,user_id,action,entity_type,entity_id,after) values ($1,$2,$3,'approval_request',$4,$5::jsonb)`, [tenantId,userId,`approval.${status}`,id,JSON.stringify({status,note:body.note??null})]);
    return Response.json({data:{id,status}});
  });
}
