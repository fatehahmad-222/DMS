import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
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

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'staff:view');
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['tenant_id = $1', 'deleted_at is null'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(code ilike $${values.length} or full_name ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from staff where ${where}`,
      values,
    );
    const rows = await client.query(
      `${staffSelect} where ${where} order by full_name asc limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(rows.rows.map(mapStaffRow), count.rows[0]?.total ?? 0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'staff:manage');
    if (denied) return denied;
    try {
      const body = staffSchema.parse(await request.json());
      if (await codeExists(client, 'staff', tenantId, body.code)) {
        return conflict('A staff member with this code already exists');
      }
      if (body.branchId && !(await branchBelongsToTenant(client, body.branchId, tenantId))) {
        return notFound('Branch not found');
      }
      const result = await client.query<{ id: string }>(
        `insert into staff (tenant_id, code, full_name, designation, role_type, phone, email,
             branch_id, join_date, address, is_active, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         returning id`,
        [
          tenantId, body.code, body.fullName, body.designation ?? null, body.roleType,
          body.phone ?? null, body.email ?? null, body.branchId ?? null, body.joinDate ?? null,
          body.address ?? null, body.isActive, userId,
        ],
      );
      return Response.json({ data: { id: result.rows[0].id, code: body.code } }, { status: 201 });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
