import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import { dateOnly, optionalText, requiredDate, validationError } from '@/lib/master-server';

const targetSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  periodStart: requiredDate,
  periodEnd: requiredDate,
  scopeType: z.enum(['company', 'brand', 'product', 'salesman', 'team', 'overall']).default('overall'),
  targetType: z.enum(['value', 'volume', 'lines', 'new_outlets', 'collections', 'strike_rate']).default('value'),
  targetValue: z.coerce.number().nonnegative().default(0),
  notes: optionalText,
}).refine((data) => data.periodEnd >= data.periodStart, {
  message: 'Period end must be on or after period start',
  path: ['periodEnd'],
});

const selectColumns = `select id, name, period_start, period_end, scope_type, scope_id, target_type,
       target_value, achieved_value, notes
  from targets`;

function mapRow(row: any) {
  return {
    id: row.id,
    name: row.name,
    periodStart: dateOnly(row.period_start),
    periodEnd: dateOnly(row.period_end),
    scopeType: row.scope_type ?? 'overall',
    scopeId: row.scope_id ?? '',
    targetType: row.target_type ?? 'value',
    targetValue: Number(row.target_value ?? 0),
    achievedValue: Number(row.achieved_value ?? 0),
    notes: row.notes ?? '',
  };
}

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'target:view');
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(name ilike $${values.length} or target_type ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from targets where ${where}`,
      values,
    );
    const rows = await client.query(
      `${selectColumns} where ${where} order by period_start desc, name asc limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(rows.rows.map(mapRow), count.rows[0]?.total ?? 0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'target:manage');
    if (denied) return denied;
    try {
      const body = targetSchema.parse(await request.json());
      const result = await client.query<{ id: string }>(
        `insert into targets (tenant_id, name, period_start, period_end, scope_type,
             target_type, target_value, notes, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         returning id`,
        [
          tenantId, body.name, body.periodStart, body.periodEnd, body.scopeType,
          body.targetType, body.targetValue, body.notes ?? null, userId,
        ],
      );
      return Response.json({ data: { id: result.rows[0].id, name: body.name } }, { status: 201 });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}

