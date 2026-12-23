import { z } from 'zod';
import { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } from '@/lib/api-helpers';

const emptyToNull=(v:unknown)=>(typeof v==='string'&&v.trim()===''?null:v);
const optUuid=z.preprocess(emptyToNull,z.string().uuid().nullable().optional());
const optText=z.preprocess(emptyToNull,z.string().trim().nullable().optional());
const schema=z.object({
  companyId:optUuid,
  claimDate:z.coerce.date(),
  claimType:z.enum(['scheme','shortage','return','expiry','damage','other']).default('scheme'),
  deadlineDate:z.preprocess(emptyToNull,z.coerce.date().nullable().optional()),
  subtotal:z.coerce.number().nonnegative().default(0),
  notes:optText,
});

export async function GET(request:Request){
  const q=parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'claim:view'); if(denied) return denied;
    const values:any[]=[tenantId]; const cond=['c.tenant_id=$1'];
    if(q.search){ values.push(`%${q.search}%`); cond.push(`(c.claim_no ilike $${values.length} or co.name ilike $${values.length} or c.claim_type ilike $${values.length})`); }
    const where=cond.join(' and ');
    const count=await client.query(`select count(*)::int as total from claims c left join companies co on co.id=c.company_id where ${where}`, values);
    const rows=await client.query(`select c.id,c.claim_no,c.claim_date,c.claim_type,c.status,c.subtotal::text,c.approved_amount::text,c.settled_amount::text,c.deadline_date,co.name as company_name
      from claims c left join companies co on co.id=c.company_id where ${where} order by c.claim_date desc, c.created_at desc limit $${values.length+1} offset $${values.length+2}`, [...values,q.pageSize,q.offset]);
    return paginated(rows.rows.map((r:any)=>({id:r.id,claimNo:r.claim_no,companyName:r.company_name??'-',claimType:r.claim_type??'-',claimDate:r.claim_date,deadlineDate:r.deadline_date,status:r.status,subtotal:Number(r.subtotal??0),approvedAmount:Number(r.approved_amount??0),settledAmount:Number(r.settled_amount??0)})), count.rows[0]?.total??0, q);
  });
}

export async function POST(request:Request){
  return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'claim:manage'); if(denied) return denied;
    const body=schema.parse(await request.json());
    if(body.companyId){ const c=await client.query('select id from companies where id=$1 and tenant_id=$2 and deleted_at is null',[body.companyId,tenantId]); if(!c.rows[0]) return Response.json({error:{code:'NOT_FOUND',message:'Company not found'}},{status:404}); }
    const n=await client.query(`select coalesce(max(substring(claim_no from '([0-9]+)$')::int),0)+1 as next from claims where tenant_id=$1`,[tenantId]);
    const claimNo=`CLM-${String(n.rows[0]?.next ?? 1).padStart(5,'0')}`;
    const ins=await client.query(`insert into claims (tenant_id, company_id, claim_no, claim_date, claim_type, status, subtotal, approved_amount, settled_amount, deadline_date, notes, created_by)
      values ($1,$2,$3,$4,$5,'draft',$6,0,0,$7,$8,$9) returning id`, [tenantId,body.companyId??null,claimNo,body.claimDate,body.claimType,body.subtotal,body.deadlineDate??null,body.notes??null,userId]);
    await client.query(`insert into audit_logs (tenant_id,user_id,action,entity_type,entity_id,after) values ($1,$2,'claim.created','claim',$3,$4::jsonb)`,[tenantId,userId,ins.rows[0].id,JSON.stringify({claimNo,status:'draft'})]);
    return Response.json({data:{id:ins.rows[0].id, claimNo}}, {status:201});
  });
}
