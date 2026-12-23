import { denyPermission, tenantApi } from '@/lib/api-helpers';
export async function GET(){
  return tenantApi(async (client,{tenantId,permissions,userId})=>{
    const denied=denyPermission(permissions,'portal:order'); if(denied) return denied;
    const r=await client.query(`select id,name,code,branch_id from retailers where tenant_id=$1 and portal_user_id=$2 and deleted_at is null limit 1`,[tenantId,userId]);
    const row=r.rows[0]; if(!row) return Response.json({error:{code:'FORBIDDEN',message:'Portal retailer account not linked'}},{status:403});
    return Response.json({data:{retailerId:row.id,name:row.name,code:row.code}});
  });
}
