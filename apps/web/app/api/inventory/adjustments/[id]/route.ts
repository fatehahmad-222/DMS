import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'inventory:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Adjustment not found'}},{status:404});
    const h=await client.query(`select sa.id, sa.adjustment_no, sa.adjustment_date, sa.adjustment_type, sa.status, sa.total_value::text, sa.notes, sa.branch_id, sa.warehouse_id, w.name as warehouse_name
      from stock_adjustments sa left join warehouses w on w.id=sa.warehouse_id where sa.id=$1 and sa.tenant_id=$2 limit 1`,[id,tenantId]);
    const row=h.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Adjustment not found'}},{status:404});
    const lines=await client.query(`select sal.id, sal.product_id, p.code as product_code, p.name as product_name, sal.qty_delta::text, sal.unit_cost::text, sal.batch_id
      from stock_adjustment_lines sal left join products p on p.id=sal.product_id where sal.stock_adjustment_id=$1 and sal.tenant_id=$2 order by sal.created_at asc`,[id,tenantId]);
    return Response.json({data:{id:row.id, adjustmentNo:row.adjustment_no, adjustmentDate:row.adjustment_date, adjustmentType:row.adjustment_type, status:row.status, totalValue:Number(row.total_value??0), notes:row.notes??'', branchId:row.branch_id, warehouseId:row.warehouse_id, warehouseName:row.warehouse_name??'-', lines:lines.rows.map((l:any)=>({id:l.id,productId:l.product_id,productCode:l.product_code??'',productName:l.product_name??'Product',qtyDelta:Number(l.qty_delta??0),unitCost:Number(l.unit_cost??0),batchId:l.batch_id}))}});
  });
}
