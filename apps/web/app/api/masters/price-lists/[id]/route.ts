import type { PoolClient } from 'pg';
import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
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

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'product:view');
    if (denied) return denied;
    const result = await client.query(
      `${selectColumns} where id = $1 and tenant_id = $2 and deleted_at is null limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Price list not found');
    return Response.json({ data: mapRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, ['product:manage', 'scheme:manage']);
    if (denied) return denied;
    try {
      const body = priceListSchema.parse(await request.json());
      if (await versionExists(client, tenantId, body.code, body.version, id)) {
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
      const result = await client.query(
        `update price_lists
         set code = $3, name = $4, company_id = $5, outlet_class = $6, valid_from = $7,
             valid_to = $8, version = $9, status = $10, updated_by = $11, updated_at = now()
         where id = $1 and tenant_id = $2 and deleted_at is null
         returning id`,
        [
          id, tenantId, body.code, body.name, body.companyId ?? null, body.outletClass ?? null,
          body.validFrom, body.validTo ?? null, body.version, body.status, userId,
        ],
      );
      if (!result.rows[0]) return notFound('Price list not found');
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
    const denied = denyPermission(permissions, ['product:manage', 'scheme:manage']);
    if (denied) return denied;
    const result = await client.query(
      `update price_lists set deleted_at = now(), updated_by = $3, updated_at = now()
       where id = $1 and tenant_id = $2 and deleted_at is null returning id`,
      [id, tenantId, userId],
    );
    if (!result.rows[0]) return notFound('Price list not found');
    return Response.json({ data: { id } });
  });
}
