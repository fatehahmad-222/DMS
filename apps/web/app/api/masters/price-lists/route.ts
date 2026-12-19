import type { PoolClient } from 'pg';
import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import {
  companyBelongsToTenant,
  conflict,
  dateOnly,
  notFound,
  optionalDate,
  optionalUuid,
  requiredDate,
  validationError,
} from '@/lib/master-server';

const priceListSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  companyId: optionalUuid,
  outletClass: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    z.enum(['A', 'B', 'C']).nullable().optional(),
  ),
  validFrom: requiredDate,
  validTo: optionalDate,
  version: z.coerce.number().int().positive().default(1),
  status: z.enum(['draft', 'active', 'expired']).default('active'),
});

const selectColumns = `select id, code, name, company_id, outlet_class, valid_from, valid_to, version, status
  from price_lists`;

function mapRow(row: any) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    companyId: row.company_id ?? '',
    outletClass: row.outlet_class ?? '',
    validFrom: dateOnly(row.valid_from),
    validTo: dateOnly(row.valid_to),
    version: row.version ?? 1,
    status: row.status,
  };
}

async function versionExists(
  client: PoolClient,
  tenantId: string,
  code: string,
  version: number,
  excludeId?: string,
) {
  const values: unknown[] = [tenantId, code, version];
  let sql = `select count(*)::text as count from price_lists
             where tenant_id = $1 and lower(code) = lower($2) and version = $3 and deleted_at is null`;
  if (excludeId) {
    values.push(excludeId);
    sql += ` and id <> $${values.length}`;
  }
  const result = await client.query<{ count: string }>(sql, values);
  return result.rows[0]?.count !== '0';
}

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
      `select count(*)::int as total from price_lists where ${where}`,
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
    const denied = denyPermission(permissions, ['product:manage', 'scheme:manage']);
    if (denied) return denied;
    try {
      const body = priceListSchema.parse(await request.json());
      if (await versionExists(client, tenantId, body.code, body.version)) {
        return conflict('A price list with this code and version already exists');
      }
      if (body.companyId && !(await companyBelongsToTenant(client, body.companyId, tenantId))) {
        return notFound('Company not found');
      }
      if (body.validTo && body.validTo < body.validFrom) {
        return Response.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Valid to date must be on or after valid from date' } },
          { status: 400 },
        );
      }
      const result = await client.query<{ id: string }>(
        `insert into price_lists (tenant_id, company_id, code, name, outlet_class,
             valid_from, valid_to, version, status, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         returning id`,
        [
          tenantId, body.companyId ?? null, body.code, body.name, body.outletClass ?? null,
          body.validFrom, body.validTo ?? null, body.version, body.status, userId,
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
