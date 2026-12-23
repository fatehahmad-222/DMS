import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'claim:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Claim not found'}},{status:404});
    const r=await client.query(`select c.id,c.claim_no,c.claim_date,c.claim_type,c.status,c.subtotal::text,c.approved_amount::text,c.settled_amount::text,c.deadline_date,c.notes,c.company_id,co.name as company_name
      from claims c left join companies co on co.id=c.company_id where c.id=$1 and c.tenant_id=$2 limit 1`,[id,tenantId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Claim not found'}},{status:404});
    return Response.json({data:{id:row.id,claimNo:row.claim_no,claimDate:row.claim_date,claimType:row.claim_type,status:row.status,subtotal:Number(row.subtotal??0),approvedAmount:Number(row.approved_amount??0),settledAmount:Number(row.settled_amount??0),deadlineDate:row.deadline_date,notes:row.notes??'',companyId:row.company_id,companyName:row.company_name??'-'}});
  });
}
