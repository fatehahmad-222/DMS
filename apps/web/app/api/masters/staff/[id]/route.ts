import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import {
  branchBelongsToTenant,
  codeExists,
  conflict,
  mapStaffRow,
  notFound,
  optionalDate,
  optionalEmail,
  optionalText,
  optionalUuid,
  staffSelect,
  validationError,
} from '@/lib/master-server';

const staffSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  fullName: z.string().trim().min(1, 'Name is required'),
  designation: optionalText,
  roleType: z.enum([
    'manager', 'supervisor', 'order_booker', 'van_salesman', 'delivery_man',
    'recovery_officer', 'accountant', 'store_keeper', 'other',
  ]).default('order_booker'),
  phone: optionalText,
  email: optionalEmail,
  branchId: optionalUuid,
  joinDate: optionalDate,
  address: optionalText,
  isActive: z.coerce.boolean().default(true),
});

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'staff:view');
    if (denied) return denied;
    const result = await client.query(
      `${staffSelect} where id = $1 and tenant_id = $2 and deleted_at is null limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Staff member not found');
    return Response.json({ data: mapStaffRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'staff:manage');
    if (denied) return denied;
    try {
      const body = staffSchema.parse(await request.json());
      if (await codeExists(client, 'staff', tenantId, body.code, id)) {
        return conflict('A staff member with this code already exists');
      }
      if (body.branchId && !(await branchBelongsToTenant(client, body.branchId, tenantId))) {
        return notFound('Branch not found');
      }
      const result = await client.query(
        `update staff
         set code = $3, full_name = $4, designation = $5, role_type = $6, phone = $7, email = $8,
             branch_id = $9, join_date = $10, address = $11, is_active = $12,
             updated_by = $13, updated_at = now()
         where id = $1 and tenant_id = $2 and deleted_at is null
         returning id`,
        [
          id, tenantId, body.code, body.fullName, body.designation ?? null, body.roleType,
          body.phone ?? null, body.email ?? null, body.branchId ?? null, body.joinDate ?? null,
          body.address ?? null, body.isActive, userId,
        ],
      );
      if (!result.rows[0]) return notFound('Staff member not found');
      return Response.json({ data: { id } });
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
    const denied = denyPermission(permissions, 'staff:manage');
    if (denied) return denied;
    const result = await client.query(
      `update staff set deleted_at = now(), updated_by = $3, updated_at = now()
       where id = $1 and tenant_id = $2 and deleted_at is null returning id`,
      [id, tenantId, userId],
    );
    if (!result.rows[0]) return notFound('Staff member not found');
    return Response.json({ data: { id } });
  });
}
