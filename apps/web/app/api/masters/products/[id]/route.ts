import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
const idSchema=z.string().uuid();
const schema=z.object({
  code:z.string().trim().min(1).optional(),
  name:z.string().trim().min(1).optional(),
  barcode:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().trim().nullable().optional()),
  companyId:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().uuid().nullable().optional()),
  categoryId:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().uuid().nullable().optional()),
  taxGroupId:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().uuid().nullable().optional()),
  baseUom:z.preprocess(v=>typeof v==='string'&&v.trim()===''?null:v, z.string().trim().max(20).nullable().optional()),
  packSize:z.coerce.number().positive().optional(),
  purchasePrice:z.coerce.number().nonnegative().optional(),
  tradePrice:z.coerce.number().nonnegative().optional(),
  trackBatch:z.coerce.boolean().optional(),
  trackExpiry:z.coerce.boolean().optional(),
  shelfLifeDays:z.preprocess(v=>v===''||v===null||v===undefined?null:v, z.coerce.number().int().positive().nullable().optional()),
  minStock:z.coerce.number().nonnegative().optional(),
  status:z.enum(['active','discontinued']).optional(),
});
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,permissions})=>{
    const denied=denyPermission(permissions,'product:view'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Product not found'}},{status:404});
    const r=await client.query(`select p.id,p.code,p.name,p.barcode,p.company_id,p.category_id,p.tax_group_id,p.base_uom,p.pack_size,p.purchase_price::text,p.trade_price::text,p.track_batch,p.track_expiry,p.shelf_life_days,p.min_stock,p.status,c.name as company_name,cat.name as category_name
      from products p left join companies c on c.id=p.company_id left join categories cat on cat.id=p.category_id where p.id=$1 and p.tenant_id=$2 and p.deleted_at is null limit 1`,[id,tenantId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'NOT_FOUND',message:'Product not found'}},{status:404});
    return Response.json({data:{id:row.id,code:row.code,name:row.name,barcode:row.barcode??'',companyId:row.company_id??null,categoryId:row.category_id??null,taxGroupId:row.tax_group_id??null,baseUom:row.base_uom??'PCS',packSize:Number(row.pack_size??1),purchasePrice:Number(row.purchase_price??0),tradePrice:Number(row.trade_price??0),trackBatch:row.track_batch??false,trackExpiry:row.track_expiry??false,shelfLifeDays:row.shelf_life_days??null,minStock:Number(row.min_stock??0),status:row.status,companyName:row.company_name??'',categoryName:row.category_name??''}});
  });
}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params; return tenantApi(async (client,{tenantId,userId,permissions})=>{
    const denied=denyPermission(permissions,'product:manage'); if(denied) return denied;
    if(!idSchema.safeParse(id).success) return Response.json({error:{code:'NOT_FOUND',message:'Product not found'}},{status:404});
    const body=schema.parse(await request.json());
    if(body.categoryId){
      const category=await client.query('select id from categories where id=$1 and tenant_id=$2 and deleted_at is null',[body.categoryId,tenantId]);
      if(!category.rows[0]) return Response.json({error:{code:'NOT_FOUND',message:'Category not found'}},{status:404});
    }
    const fields:string[]=[]; const values:any[]=[]; let i=1;
    const map:Record<string,string>={code:'code',name:'name',barcode:'barcode',companyId:'company_id',categoryId:'category_id',taxGroupId:'tax_group_id',baseUom:'base_uom',packSize:'pack_size',purchasePrice:'purchase_price',tradePrice:'trade_price',trackBatch:'track_batch',trackExpiry:'track_expiry',shelfLifeDays:'shelf_life_days',minStock:'min_stock',status:'status'};
    for(const [k,col] of Object.entries(map)){ if((body as any)[k]!==undefined){ fields.push(`${col}=$${i++}`); values.push((body as any)[k]); } }
    if(!fields.length) return Response.json({error:{code:'VALIDATION_ERROR',message:'No fields to update'}},{status:400});
    fields.push('updated_at=now()'); fields.push(`updated_by=$${i++}`); values.push(userId); values.push(id,tenantId);
    const res=await client.query(`update products set ${fields.join(', ')} where id=$${i++} and tenant_id=$${i} and deleted_at is null returning id`, values);
    if(!res.rows[0]) return Response.json({error:{code:'NOT_FOUND',message:'Product not found'}},{status:404});
    await client.query(`insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after) values ($1,$2,'product.updated','product',$3,$4::jsonb)`,[tenantId,userId,id,JSON.stringify(body)]);
    return Response.json({data:{id}});
  });
}
