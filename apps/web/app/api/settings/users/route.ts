import { z } from 'zod';
import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { randomUUID } from 'node:crypto';
import { hashPassword } from '@/lib/password';

const schema=z.object({ fullName:z.string().trim().min(1), email:z.string().trim().email(), phone:z.string().trim().optional().nullable(), password:z.string().min(6).optional().nullable(), roleIds:z.array(z.string().uuid()).default([]), status:z.enum(['active','inactive']).default('active') });
export async function GET(request:Request){
  const q=parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'user:view'); if(denied) return denied;
    const values:any[]=[tenantId]; const cond=['u.tenant_id=$1','u.deleted_at is null'];
    if(q.search){ values.push(`%${q.search}%`); cond.push(`(u.full_name ilike $${values.length} or u.email ilike $${values.length})`); }
    const where=cond.join(' and ');
    const count=await client.query(`select count(*)::int as total from users u where ${where}`, values);
    const rows=await client.query(`select u.id,u.full_name,u.email,u.phone,u.status,u.last_login_at,(select string_agg(r.name, ', ' order by r.name) from user_roles ur join roles r on r.id=ur.role_id where ur.user_id=u.id) as roles
      from users u where ${where} order by u.full_name asc limit $${values.length+1} offset $${values.length+2}`, [...values,q.pageSize,q.offset]);
    return paginated(rows.rows.map((r:any)=>({id:r.id,fullName:r.full_name,email:r.email,phone:r.phone??'-',roles:r.roles??'-',status:r.status,lastLoginAt:r.last_login_at})), count.rows[0]?.total??0, q);
  });
}
export async function POST(request:Request){
  return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'user:manage'); if(denied) return denied;
    const body=schema.parse(await request.json());
    const passwordHash = body.password ? await hashPassword(body.password) : null;
    const id=randomUUID();
    await client.query(`insert into users (id, tenant_id, email, full_name, phone, password_hash, status, locale) values ($1,$2,$3,$4,$5,$6,$7,'en')`, [id,tenantId,body.email.toLowerCase(),body.fullName,body.phone??null,passwordHash,body.status]);
    for(const roleId of body.roleIds){ await client.query(`insert into user_roles (tenant_id,user_id,role_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing`,[tenantId,id,roleId,userId]); }
    await client.query(`insert into audit_logs (tenant_id,user_id,action,entity_type,entity_id,after) values ($1,$2,'user.created','user',$3,$4::jsonb)`,[tenantId,userId,id,JSON.stringify({email:body.email,fullName:body.fullName})]);
    return Response.json({data:{id}}, {status:201});
  });
}
