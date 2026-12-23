import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
export async function POST(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'inventory:manage'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Adjustment not found'}},{status:404});
    await client.query('begin');
    try {
      const h=await client.query(`select * from stock_adjustments where id=$1 and tenant_id=$2 for update`,[id,tenantId]);
      const adj=h.rows[0]; if(!adj){ await client.query('rollback'); return Response.json({error:{code:'NOT_FOUND',message:'Adjustment not found'}},{status:404}); }
      if(adj.status!=='draft' && adj.status!=='approved'){ await client.query('rollback'); return Response.json({error:{code:'CONFLICT',message:'Only draft/approved adjustments can be posted'}},{status:409}); }
      const lines=await client.query(`select * from stock_adjustment_lines where stock_adjustment_id=$1 and tenant_id=$2`,[id,tenantId]);
      for(const line of lines.rows){
        const delta=Number(line.qty_delta??0);
        const bal=await client.query(`select id, qty::text, avg_cost::text from stock_balances where tenant_id=$1 and warehouse_id=$2 and product_id=$3 and ((batch_id is null and $4::uuid is null) or batch_id=$4::uuid) limit 1 for update`,[tenantId,adj.warehouse_id,line.product_id,line.batch_id]);
        const currentQty = Number(bal.rows[0]?.qty ?? 0);
        const newQty = currentQty + delta;
        if(newQty < -0.0001){ await client.query('rollback'); return Response.json({error:{code:'CONFLICT',message:'Adjustment would make stock negative'}},{status:409}); }
        if(bal.rows[0]) await client.query(`update stock_balances set qty=$2, updated_at=now() where id=$1`,[bal.rows[0].id,newQty]);
        else await client.query(`insert into stock_balances (tenant_id, warehouse_id, product_id, batch_id, qty, reserved_qty, avg_cost) values ($1,$2,$3,$4,$5,0,$6)`,[tenantId,adj.warehouse_id,line.product_id,line.batch_id,newQty, line.unit_cost ?? 0]);
        await client.query(`insert into stock_movements (tenant_id, branch_id, warehouse_id, product_id, batch_id, movement_type, qty_base, unit_cost, value, ref_type, ref_id, movement_date, notes, created_by)
          values ($1,$2,$3,$4,$5,'adjustment',$6,$7,$8,'stock_adjustment',$9,$10,$11,$12)`, [tenantId,adj.branch_id,adj.warehouse_id,line.product_id,line.batch_id,delta,line.unit_cost??0, Math.abs(delta)*Number(line.unit_cost??0), id, adj.adjustment_date, adj.notes??null, userId]);
      }
      await client.query(`update stock_adjustments set status='posted', posted_by=$2, posted_at=now(), updated_at=now() where id=$1`,[id,userId]);
      await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'stock_adjustment.posted','stock_adjustment',$3,$4::jsonb)`,[tenantId,userId,id,JSON.stringify({status:'posted'})]);
      await client.query('commit');
      return Response.json({data:{id,status:'posted'}});
    } catch(e:any){ await client.query('rollback'); return Response.json({error:{code:'INTERNAL_ERROR',message:e?.message ?? 'Failed to post adjustment'}},{status:500}); }
  });
}
