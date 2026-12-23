import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();

export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'sale:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Order not found'}},{status:404});
    const h=await client.query(`select o.id,o.order_no,o.order_date,o.status,o.credit_status,o.subtotal::text,o.discount_amount::text,o.tax_amount::text,o.total::text,o.notes,
      o.branch_id,o.warehouse_id,o.retailer_id,o.route_id,o.salesman_staff_id,o.invoice_id,
      r.name as retailer_name, b.name as branch_name, w.name as warehouse_name
      from sales_orders o left join retailers r on r.id=o.retailer_id left join branches b on b.id=o.branch_id left join warehouses w on w.id=o.warehouse_id
      where o.id=$1 and o.tenant_id=$2 limit 1`,[id,tenantId]);
    const row=h.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Order not found'}},{status:404});
    const lines=await client.query(`select sol.id,sol.product_id,p.code as product_code,p.name as product_name,sol.qty::text,sol.unit_price::text,sol.discount_amount::text,sol.tax_amount::text,sol.line_total::text
      from sales_order_lines sol left join products p on p.id=sol.product_id where sol.sales_order_id=$1 and sol.tenant_id=$2 order by sol.created_at asc`,[id,tenantId]);
    return Response.json({data:{id:row.id, orderNo:row.order_no, orderDate:row.order_date, status:row.status, creditStatus:row.credit_status, subtotal:Number(row.subtotal??0), discountAmount:Number(row.discount_amount??0), taxAmount:Number(row.tax_amount??0), total:Number(row.total??0), notes:row.notes??'', branchId:row.branch_id, warehouseId:row.warehouse_id, retailerId:row.retailer_id, routeId:row.route_id, salesmanStaffId:row.salesman_staff_id, invoiceId:row.invoice_id, retailerName:row.retailer_name??'-', branchName:row.branch_name??'-', warehouseName:row.warehouse_name??'-', lines:lines.rows.map((l:any)=>({id:l.id,productId:l.product_id,productCode:l.product_code??'',productName:l.product_name??'Product',qty:Number(l.qty??0),unitPrice:Number(l.unit_price??0),discountAmount:Number(l.discount_amount??0),taxAmount:Number(l.tax_amount??0),lineTotal:Number(l.line_total??0)}))}});
  });
}
