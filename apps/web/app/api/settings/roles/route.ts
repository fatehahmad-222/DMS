import { denyPermission, tenantApi } from '@/lib/api-helpers';
export async function GET(){ return tenantApi(async (client,{tenantId,permissions})=>{ const denied=denyPermission(permissions,'user:view'); if(denied) return denied; const r=await client.query('select id,code,name from roles where tenant_id=$1 order by name asc',[tenantId]); return Response.json({data:r.rows}); }); }
