import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
const schema=z.object({ allocations: z.array(z.object({ invoiceId:z.string().uuid(), amount:z.coerce.number().positive() })).min(1) });
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'collection:manage'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Receipt not found'}},{status:404});
    const body=schema.parse(await request.json());
    await client.query('begin');
    try{
      const r=await client.query(`select * from receipts where id=$1 and tenant_id=$2 for update`,[id,tenantId]);
      const rc=r.rows[0]; if(!rc){ await client.query('rollback'); return Response.json({error:{code:'NOT_FOUND',message:'Receipt not found'}},{status:404}); }
      let remaining = Number(rc.unallocated_amount ?? 0);
      for(const a of body.allocations){
        if(a.amount > remaining + 0.0001){ await client.query('rollback'); return Response.json({error:{code:'VALIDATION_ERROR',message:'Allocation exceeds unallocated amount'}},{status:400}); }
        const inv=await client.query(`select id, balance::text from invoices where id=$1 and tenant_id=$2 and retailer_id=$3 for update`,[a.invoiceId,tenantId,rc.retailer_id]);
        const invoice=inv.rows[0]; if(!invoice){ await client.query('rollback'); return Response.json({error:{code:'NOT_FOUND',message:'Invoice not found'}},{status:404}); }
        const bal=Number(invoice.balance ?? 0);
        if(a.amount > bal + 0.0001){ await client.query('rollback'); return Response.json({error:{code:'VALIDATION_ERROR',message:'Allocation exceeds invoice balance'}},{status:400}); }
        await client.query(`insert into receipt_allocations (tenant_id, receipt_id, invoice_id, amount) values ($1,$2,$3,$4)`,[tenantId,id,a.invoiceId,a.amount]);
        await client.query(`update invoices set paid_amount = paid_amount + $2, balance = greatest(0, balance - $2), updated_at=now() where id=$1`,[a.invoiceId,a.amount]);
        remaining = Number((remaining - a.amount).toFixed(4));
      }
      const allocated = Number((Number(rc.amount??0) - remaining).toFixed(4));
      await client.query(`update receipts set allocated_amount=$2, unallocated_amount=$3, updated_at=now() where id=$1`,[id,allocated,remaining]);
      await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'receipt.allocated','receipt',$3,$4::jsonb)`,[tenantId,userId,id,JSON.stringify({allocatedAmount:allocated,unallocatedAmount:remaining})]);
      await client.query('commit');
      return Response.json({data:{id,allocatedAmount:allocated,unallocatedAmount:remaining}});
    } catch(e:any){ await client.query('rollback'); return Response.json({error:{code:'INTERNAL_ERROR',message:e?.message ?? 'Failed to allocate receipt'}},{status:500}); }
  });
}
