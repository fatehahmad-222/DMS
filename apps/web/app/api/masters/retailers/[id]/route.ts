import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

const idSchema=z.string().uuid();
const schema=z.object({
  code:z.string().trim().min(1).optional(),
  name:z.string().trim().min(1).optional(),
  ownerName:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().trim().nullable().optional()),
  phone:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().trim().nullable().optional()),
  email:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().trim().email().nullable().optional()),
  outletClass:z.enum(['A','B','C']).optional(),
  creditLimit:z.coerce.number().nonnegative().optional(),
  creditDays:z.coerce.number().int().nonnegative().optional(),
  status:z.enum(['pending','active','blocked']).optional(),
});

export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'retailer:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Retailer not found'}},{status:404});
    const r=await client.query(`select id, code, name, owner_name, phone, email, outlet_class, credit_limit::text, credit_days, balance::text, status from retailers where id=$1 and tenant_id=$2 and deleted_at is null limit 1`,[id,tenantId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Retailer not found'}},{status:404});
    return Response.json({data:{id:row.id, code:row.code, name:row.name, ownerName:row.owner_name??'', phone:row.phone??'', email:row.email??'', outletClass:row.outlet_class??'C', creditLimit:Number(row.credit_limit??0), creditDays:Number(row.credit_days??0), balance:Number(row.balance??0), status:row.status}});
  });
}

export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'retailer:manage'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Retailer not found'}},{status:404});
    const body=schema.parse(await request.json());
    const fields:string[]=[]; const values:any[]=[]; let i=1;
    const map:Record<string,string>={code:'code',name:'name',ownerName:'owner_name',phone:'phone',email:'email',outletClass:'outlet_class',creditLimit:'credit_limit',creditDays:'credit_days',status:'status'};
    for(const [k,col] of Object.entries(map)){ if((body as any)[k]!==undefined){ fields.push(`${col}=$${i++}`); values.push((body as any)[k]); } }
    if(!fields.length) return Response.json({error:{code:'VALIDATION_ERROR',message:'No fields to update'}},{status:400});
    fields.push(`updated_at=now()`); fields.push(`updated_by=$${i++}`); values.push(userId);
    values.push(id, tenantId);
    const res=await client.query(`update retailers set ${fields.join(', ')} where id=$${i++} and tenant_id=$${i} and deleted_at is null returning id`, values);
    if(!res.rows[0]) return Response.json({error:{code:'NOT_FOUND',message:'Retailer not found'}},{status:404});
    await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'retailer.updated','retailer',$3,$4::jsonb)`,[tenantId,userId,id,JSON.stringify(body)]);
    return Response.json({data:{id}});
  });
}
