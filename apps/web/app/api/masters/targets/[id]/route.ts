import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { dateOnly, notFound, optionalText, requiredDate, validationError } from '@/lib/master-server';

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

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'target:view');
    if (denied) return denied;
    const result = await client.query(
      `${selectColumns} where id = $1 and tenant_id = $2 limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Target not found');
    return Response.json({ data: mapRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'target:manage');
    if (denied) return denied;
    try {
      const body = targetSchema.parse(await request.json());
      const result = await client.query(
        `update targets
         set name = $3, period_start = $4, period_end = $5, scope_type = $6,
             target_type = $7, target_value = $8, notes = $9, updated_by = $10, updated_at = now()
         where id = $1 and tenant_id = $2
         returning id`,
        [
          id, tenantId, body.name, body.periodStart, body.periodEnd, body.scopeType,
          body.targetType, body.targetValue, body.notes ?? null, userId,
        ],
      );
      if (!result.rows[0]) return notFound('Target not found');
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
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'target:manage');
    if (denied) return denied;
    const result = await client.query(
      'delete from targets where id = $1 and tenant_id = $2 returning id',
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Target not found');
    return Response.json({ data: { id } });
  });
}
