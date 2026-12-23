import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
const schema=z.object({status:z.enum(['submitted','approved','settled','rejected','cancelled']), approvedAmount:z.coerce.number().nonnegative().optional(), settledAmount:z.coerce.number().nonnegative().optional()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'claim:manage'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Claim not found'}},{status:404});
    const body=schema.parse(await request.json());
    const cur=await client.query('select status, subtotal::text from claims where id=$1 and tenant_id=$2 limit 1',[id,tenantId]);
    const row=cur.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Claim not found'}},{status:404});
    const approved = body.approvedAmount ?? (body.status==='approved' || body.status==='settled' ? Number(row.subtotal??0) : undefined);
    const settled = body.settledAmount ?? (body.status==='settled' ? (approved ?? Number(row.subtotal??0)) : undefined);
    const fields=['status=$3','updated_at=now()']; const values:any[]=[id,tenantId,body.status]; let i=4;
    if(approved!==undefined){ fields.push(`approved_amount=$${i++}`); values.push(approved); }
    if(settled!==undefined){ fields.push(`settled_amount=$${i++}`); values.push(settled); }
    await client.query(`update claims set ${fields.join(', ')} where id=$1 and tenant_id=$2`, values);
    await client.query(`insert into audit_logs (tenant_id,user_id,action,entity_type,entity_id,after) values ($1,$2,$3,'claim',$4,$5::jsonb)`,[tenantId,userId,`claim.${body.status}`,id,JSON.stringify({status:body.status,approvedAmount:approved,settledAmount:settled})]);
    return Response.json({data:{id,status:body.status}});
  });
}
