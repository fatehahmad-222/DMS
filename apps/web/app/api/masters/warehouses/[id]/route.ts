import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import {
  branchBelongsToTenant,
  codeExists,
  conflict,
  notFound,
  optionalUuid,
  validationError,
} from '@/lib/master-server';

const warehouseSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  branchId: optionalUuid,
  type: z.enum(['main', 'secondary', 'van', 'quarantine']).default('main'),
  isActive: z.coerce.boolean().default(true),
});

const selectColumns = `select id, code, name, branch_id, type, is_active
  from warehouses`;

function mapRow(row: any) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    branchId: row.branch_id ?? '',
    type: row.type ?? 'main',
    isActive: Boolean(row.is_active),
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'warehouse:view');
    if (denied) return denied;
    const result = await client.query(
      `${selectColumns} where id = $1 and tenant_id = $2 and deleted_at is null limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Warehouse not found');
    return Response.json({ data: mapRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'warehouse:manage');
    if (denied) return denied;
    try {
      const body = warehouseSchema.parse(await request.json());
      if (await codeExists(client, 'warehouses', tenantId, body.code, id)) {
        return conflict('A warehouse with this code already exists');
      }
      if (body.branchId && !(await branchBelongsToTenant(client, body.branchId, tenantId))) {
        return notFound('Branch not found');
      }
      const existing = await client.query<{ branch_id: string }>(
        'select branch_id from warehouses where id = $1 and tenant_id = $2 and deleted_at is null',
        [id, tenantId],
      );
      if (!existing.rows[0]) return notFound('Warehouse not found');
      const result = await client.query(
        `update warehouses
         set code = $3, name = $4, branch_id = $5, type = $6, is_active = $7,
             updated_by = $8, updated_at = now()
         where id = $1 and tenant_id = $2 and deleted_at is null
         returning id`,
        [
          id, tenantId, body.code, body.name, body.branchId ?? existing.rows[0].branch_id,
          body.type, body.isActive, userId,
        ],
      );
      return Response.json({ data: { id: result.rows[0].id } });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'warehouse:manage');
    if (denied) return denied;
    const result = await client.query(
      `update warehouses set deleted_at = now(), updated_by = $3, updated_at = now()
       where id = $1 and tenant_id = $2 and deleted_at is null returning id`,
      [id, tenantId, userId],
    );
    if (!result.rows[0]) return notFound('Warehouse not found');
    return Response.json({ data: { id } });
  });
}
