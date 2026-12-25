import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
const emptyToNull=(v:unknown)=>typeof v==='string'&&v.trim()===''?null:v;
const patchSchema=z.object({
  receiptDate:z.coerce.date().optional(),
  paymentMethod:z.enum(['cash','cheque','bank','wallet']).optional(),
  amount:z.coerce.number().positive().optional(),
  referenceNo:z.preprocess(emptyToNull,z.string().nullable().optional()),
  notes:z.preprocess(emptyToNull,z.string().nullable().optional()),
});

export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'collection:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Receipt not found'}},{status:404});
    const h=await client.query(`select rc.id, rc.receipt_no, rc.receipt_date, rc.payment_method, rc.amount::text, rc.allocated_amount::text, rc.unallocated_amount::text, rc.reference_no, rc.notes, rc.status, rc.retailer_id,
      r.name as retailer_name, r.code as retailer_code
      from receipts rc left join retailers r on r.id=rc.retailer_id where rc.id=$1 and rc.tenant_id=$2 limit 1`,[id,tenantId]);
    const row=h.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Receipt not found'}},{status:404});
    const allocs=await client.query(`select ra.id, ra.invoice_id, i.invoice_no, ra.amount::text, ra.created_at
      from receipt_allocations ra left join invoices i on i.id=ra.invoice_id where ra.receipt_id=$1 and ra.tenant_id=$2 order by ra.created_at asc`,[id,tenantId]);
    const openInvoices=await client.query(`select id, invoice_no, invoice_date, due_date, total::text, balance::text from invoices where tenant_id=$1 and retailer_id=$2 and status='posted' and balance > 0 order by invoice_date asc, invoice_no asc limit 50`,[tenantId,row.retailer_id]);
    return Response.json({data:{
      id:row.id, receiptNo:row.receipt_no, receiptDate:row.receipt_date, paymentMethod:row.payment_method, amount:Number(row.amount??0), allocatedAmount:Number(row.allocated_amount??0), unallocatedAmount:Number(row.unallocated_amount??0), referenceNo:row.reference_no??'', notes:row.notes??'', status:row.status,
      retailerId:row.retailer_id, retailerName:row.retailer_name??'-', retailerCode:row.retailer_code??'',
      allocations:allocs.rows.map((a:any)=>({id:a.id, invoiceId:a.invoice_id, invoiceNo:a.invoice_no??'-', amount:Number(a.amount??0)})),
      openInvoices:openInvoices.rows.map((i:any)=>({id:i.id, invoiceNo:i.invoice_no, invoiceDate:i.invoice_date, dueDate:i.due_date, total:Number(i.total??0), balance:Number(i.balance??0)})),
    }});
  });
}

export async function PATCH(req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Receipt not found'}},{status:404});
  try{
    return await tenantApi(async (client,{tenantId,permissions})=>{
      const denied=denyPermission(permissions,'collection:manage'); if(denied) return denied;
      const current=await client.query(`select id, receipt_no, status, amount::text, allocated_amount::text, unallocated_amount::text
        from receipts where id=$1 and tenant_id=$2 limit 1`,[id,tenantId]);
      const row=current.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Receipt not found'}},{status:404});
      const body=patchSchema.parse(await req.json());
      const allocated=Number(row.allocated_amount??0);
      if(body.amount!==undefined&&allocated>0.0001){
        return Response.json({error:{code:'CONFLICT',message:'Amount cannot be changed after it has been allocated to invoices.'}},{status:409});
      }
      const sets:string[]=['updated_at = now()'];
      const values:unknown[]=[id,tenantId];
      const add=(sql:string,value:unknown)=>{values.push(value);sets.push(`${sql} = $${values.length}`)};
      if(body.receiptDate!==undefined) add('receipt_date',body.receiptDate);
      if(body.paymentMethod!==undefined) add('payment_method',body.paymentMethod);
      if(body.referenceNo!==undefined) add('reference_no',body.referenceNo);
      if(body.notes!==undefined) add('notes',body.notes);
      if(body.amount!==undefined) { add('amount',body.amount); add('unallocated_amount',body.amount-allocated); }
      await client.query(`update receipts set ${sets.join(', ')} where id=$1 and tenant_id=$2`,values);
      return Response.json({data:{id, receiptNo:row.receipt_no, amount:body.amount??Number(row.amount??0)}});
    });
  }catch(e:any){
    if(e instanceof z.ZodError) return Response.json({error:{code:'VALIDATION_ERROR',message:e.errors[0]?.message??'Validation failed'}},{status:400});
    return Response.json({error:{code:'INTERNAL_ERROR',message:e.message??'Internal server error'}},{status:500});
  }
}
