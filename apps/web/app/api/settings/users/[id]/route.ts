import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { hashPassword } from '@/lib/password';
const idSchema=z.string().uuid();
const schema=z.object({ fullName:z.string().trim().min(1).optional(), phone:z.string().trim().optional().nullable(), status:z.enum(['active','inactive','suspended']).optional(), password:z.string().min(6).optional().nullable(), roleIds:z.array(z.string().uuid()).optional() });
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'user:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'User not found'}},{status:404});
    const r=await client.query(`select id,full_name,email,phone,status from users where id=$1 and tenant_id=$2 and deleted_at is null limit 1`,[id,tenantId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'User not found'}},{status:404});
    const roles=await client.query('select role_id from user_roles where tenant_id=$1 and user_id=$2',[tenantId,id]);
    return Response.json({data:{id:row.id,fullName:row.full_name,email:row.email,phone:row.phone??'',status:row.status,roleIds:roles.rows.map((x:any)=>x.role_id)}});
  });
}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'user:manage'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'User not found'}},{status:404});
    const body=schema.parse(await request.json());
    const fields:string[]=[]; const values:any[]=[]; let i=1;
    if(body.fullName!==undefined){ fields.push(`full_name=$${i++}`); values.push(body.fullName); }
    if(body.phone!==undefined){ fields.push(`phone=$${i++}`); values.push(body.phone||null); }
    if(body.status!==undefined){ fields.push(`status=$${i++}`); values.push(body.status); }
    if(body.password){ fields.push(`password_hash=$${i++}`); values.push(await hashPassword(body.password)); }
    if(fields.length){ fields.push('updated_at=now()'); values.push(id,tenantId); await client.query(`update users set ${fields.join(', ')} where id=$${i++} and tenant_id=$${i} and deleted_at is null`, values); }
    if(body.roleIds){ await client.query('delete from user_roles where tenant_id=$1 and user_id=$2',[tenantId,id]); for(const roleId of body.roleIds){ await client.query('insert into user_roles (tenant_id,user_id,role_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing',[tenantId,id,roleId,userId]); } }
    await client.query(`insert into audit_logs (tenant_id,user_id,action,entity_type,entity_id,after) values ($1,$2,'user.updated','user',$3,$4::jsonb)`,[tenantId,userId,id,JSON.stringify({fullName:body.fullName,status:body.status,roles:body.roleIds?.length})]);
    return Response.json({data:{id}});
  });
}
