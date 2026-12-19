import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { notFound } from '@/lib/master-server';
import { statusConflict } from '@/lib/purchases-server';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'purchase:manage');
    if (denied) return denied;
    if (!z.string().uuid().safeParse(id).success) return notFound('Purchase order not found');
    const result = await client.query<{ status: string }>(
      'select status from purchase_orders where id = $1 and tenant_id = $2 for update',
      [id, tenantId],
    );
    const row = result.rows[0];
    if (!row) return notFound('Purchase order not found');
    if (row.status !== 'draft') return statusConflict('Only draft purchase orders can be approved');
    await client.query(
      `update purchase_orders set status = 'approved', approved_by = $1, approved_at = now(), updated_by = $1, updated_at = now()
       where id = $2 and tenant_id = $3`,
      [userId, id, tenantId],
    );
    return Response.json({ data: { id, status: 'approved' } });
  });
}
