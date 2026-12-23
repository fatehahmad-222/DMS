import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

const idSchema = z.string().uuid();
async function load(client:any, tenantId:string, id:string){
  const h = await client.query(
    `select sr.id, sr.return_no, sr.return_date, sr.return_type, sr.status, sr.total::text, sr.subtotal::text, sr.tax_amount::text, sr.notes,
            sr.branch_id, sr.warehouse_id, sr.retailer_id, sr.invoice_id, r.name as retailer_name, i.invoice_no, w.name as warehouse_name
     from sales_returns sr
     left join retailers r on r.id=sr.retailer_id
     left join invoices i on i.id=sr.invoice_id
     left join warehouses w on w.id=sr.warehouse_id
     where sr.id=$1 and sr.tenant_id=$2 limit 1`, [id, tenantId]);
  const row=h.rows[0]; if(!row) return null;
  const lines = await client.query(
    `select srl.id, srl.product_id, p.code as product_code, p.name as product_name, srl.qty::text, srl.unit_price::text, srl.tax_amount::text, srl.line_total::text, srl.condition, srl.batch_id
     from sales_return_lines srl left join products p on p.id=srl.product_id
     where srl.sales_return_id=$1 and srl.tenant_id=$2 order by srl.created_at asc`, [id, tenantId]);
  return { id:row.id, returnNo:row.return_no, returnDate:row.return_date, returnType:row.return_type, status:row.status,
    total:Number(row.total??0), subtotal:Number(row.subtotal??0), taxAmount:Number(row.tax_amount??0), notes:row.notes??'',
    branchId:row.branch_id, warehouseId:row.warehouse_id, retailerId:row.retailer_id, invoiceId:row.invoice_id,
    retailerName:row.retailer_name??'-', invoiceNo:row.invoice_no??'-', warehouseName:row.warehouse_name??'-',
    lines: lines.rows.map((l:any)=>({id:l.id, productId:l.product_id, productCode:l.product_code??'', productName:l.product_name??'Product', qty:Number(l.qty??0), unitPrice:Number(l.unit_price??0), taxAmount:Number(l.tax_amount??0), lineTotal:Number(l.line_total??0), condition:l.condition, batchId:l.batch_id})) };
}

export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'sale:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Return not found'}},{status:404});
    const data=await load(client,tenantId,id); if(!data) return Response.json({error:{code:'NOT_FOUND',message:'Return not found'}},{status:404});
    return Response.json({data});
  });
}
