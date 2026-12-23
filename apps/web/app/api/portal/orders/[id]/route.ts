import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,userId,permissions,roleCodes})=>{
    const denied=denyPermission(permissions,'order:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Order not found'}},{status:404});
    const isPortal=roleCodes.includes('retailer_portal'); let retailerId:string|null=null;
    if(isPortal){ const ru=await client.query('select retailer_id from retailer_users where tenant_id=$1 and user_id=$2 limit 1',[tenantId,userId]); retailerId=ru.rows[0]?.retailer_id??null; if(!retailerId) return Response.json({error:{code:'FORBIDDEN',message:'No retailer mapping'}},{status:403}); }
    const r=await client.query(`select o.id,o.order_no,o.order_date,o.status,o.subtotal::text,o.discount_amount::text,o.tax_amount::text,o.total::text,o.notes,ret.name as retailer_name
      from sales_orders o left join retailers ret on ret.id=o.retailer_id where o.id=$1 and o.tenant_id=$2 and o.deleted_at is null limit 1`,[id,tenantId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Order not found'}},{status:404});
    if(isPortal){ const own=await client.query('select 1 from sales_orders where id=$1 and tenant_id=$2 and retailer_id=$3',[id,tenantId,retailerId]); if(!own.rows[0]) return Response.json({error:{code:'NOT_FOUND',message:'Order not found'}},{status:404}); }
    const lines=await client.query(`select l.id,l.qty::text,l.unit_price::text,l.line_total::text,p.code as product_code,p.name as product_name
      from sales_order_lines l left join products p on p.id=l.product_id where l.order_id=$1 order by l.created_at asc`,[id]);
    return Response.json({data:{id:row.id,orderNo:row.order_no,orderDate:row.order_date,status:row.status,subtotal:Number(row.subtotal??0),discountAmount:Number(row.discount_amount??0),taxAmount:Number(row.tax_amount??0),total:Number(row.total??0),notes:row.notes??'',retailerName:row.retailer_name??'-',lines:lines.rows.map((l:any)=>({id:l.id,productCode:l.product_code??'',productName:l.product_name??'-',qty:Number(l.qty??0),unitPrice:Number(l.unit_price??0),lineTotal:Number(l.line_total??0)}))}});
  });
}
