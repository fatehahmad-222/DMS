import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { codeExists, conflict, optionalUuid, validationError } from '@/lib/master-server';

const categorySchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  parentId: optionalUuid,
});

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'product:view');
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
      `select count(*)::int as total from categories where ${where}`,
      values,
    );
    const rows = await client.query(
      `select id, code, name, parent_id from categories where ${where} order by name asc limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        parentId: row.parent_id ?? null,
      })),
      count.rows[0]?.total ?? 0,
      q,
    );
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'product:manage');
    if (denied) return denied;
    try {
      const body = categorySchema.parse(await request.json());
      if (await codeExists(client, 'categories', tenantId, body.code)) {
        return conflict('A category with this code already exists');
      }
      if (body.parentId) {
        const parent = await client.query(
          'select id from categories where id = $1 and tenant_id = $2 and deleted_at is null',
          [body.parentId, tenantId],
        );
        if (!parent.rows[0]) {
          return Response.json(
            { error: { code: 'NOT_FOUND', message: 'Parent category not found' } },
            { status: 404 },
          );
        }
      }
      const result = await client.query<{ id: string }>(
        `insert into categories (tenant_id, code, name, parent_id)
         values ($1,$2,$3,$4) returning id`,
        [tenantId, body.code, body.name, body.parentId ?? null],
      );
      await client.query(
        `insert into audit_logs (tenant_id, user_id, action, entity_type, entity_id, after)
         values ($1,$2,'category.created','category',$3,$4::jsonb)`,
        [tenantId, userId, result.rows[0].id, JSON.stringify(body)],
      );
      return Response.json(
        { data: { id: result.rows[0].id, code: body.code, name: body.name } },
        { status: 201 },
      );
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
