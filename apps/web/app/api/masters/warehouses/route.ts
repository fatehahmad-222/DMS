import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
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

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'warehouse:view');
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['tenant_id = $1', 'deleted_at is null'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(code ilike $${values.length} or name ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from warehouses where ${where}`,
      values,
    );
    const rows = await client.query(
      `${selectColumns} where ${where} order by name asc limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(rows.rows.map(mapRow), count.rows[0]?.total ?? 0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'warehouse:manage');
    if (denied) return denied;
    try {
      const body = warehouseSchema.parse(await request.json());
      if (await codeExists(client, 'warehouses', tenantId, body.code)) {
        return conflict('A warehouse with this code already exists');
      }
      let branchId = body.branchId ?? null;
      if (!branchId) {
        const branch = await client.query<{ id: string }>(
          `select id from branches where tenant_id = $1 and deleted_at is null
           order by is_default desc, name asc limit 1`,
          [tenantId],
        );
        if (!branch.rows[0]) {
          return Response.json(
            { error: { code: 'VALIDATION_ERROR', message: 'Create a branch before adding warehouses' } },
            { status: 400 },
          );
        }
        branchId = branch.rows[0].id;
      } else if (!(await branchBelongsToTenant(client, branchId, tenantId))) {
        return notFound('Branch not found');
      }
      const result = await client.query<{ id: string }>(
        `insert into warehouses (tenant_id, branch_id, code, name, type, is_active, created_by)
         values ($1,$2,$3,$4,$5,$6,$7)
         returning id`,
        [tenantId, branchId, body.code, body.name, body.type, body.isActive, userId],
      );
      return Response.json({ data: { id: result.rows[0].id, code: body.code } }, { status: 201 });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
