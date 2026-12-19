import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import {
  codeExists,
  companyBelongsToTenant,
  conflict,
  dateOnly,
  notFound,
  optionalDate,
  optionalNumber,
  optionalText,
  optionalUuid,
  requiredDate,
  validationError,
} from '@/lib/master-server';

const schemeSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  description: optionalText,
  companyId: optionalUuid,
  schemeType: z.enum([
    'percent', 'flat', 'free_goods', 'slab', 'bundle', 'invoice', 'trade',
    'cash', 'mix', 'cumulative', 'launch', 'rebate',
  ]).default('percent'),
  fundingSource: z.enum(['company', 'shared', 'distributor']).default('distributor'),
  companySharePct: z.coerce.number().min(0).max(100).default(100),
  priority: z.coerce.number().int().nonnegative().default(100),
  stackable: z.coerce.boolean().default(true),
  applyDiscount: z.coerce.boolean().default(true),
  startDate: requiredDate,
  endDate: optionalDate,
  budgetAmount: optionalNumber,
  status: z.enum(['draft', 'active', 'paused', 'ended']).default('draft'),
});

const schemeSelect = `select s.id, s.code, s.name, s.description, s.company_id, s.scheme_type,
       s.funding_source, s.company_share_pct, s.priority, s.stackable, s.apply_discount,
       s.start_date, s.end_date, s.budget_amount, s.used_amount, s.status
  from schemes s`;

function mapSchemeRow(row: any) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? '',
    companyId: row.company_id ?? '',
    schemeType: row.scheme_type,
    fundingSource: row.funding_source ?? 'distributor',
    companySharePct: Number(row.company_share_pct ?? 100),
    priority: Number(row.priority ?? 100),
    stackable: Boolean(row.stackable),
    applyDiscount: Boolean(row.apply_discount),
    startDate: dateOnly(row.start_date),
    endDate: dateOnly(row.end_date),
    budgetAmount: row.budget_amount == null ? null : Number(row.budget_amount),
    status: row.status,
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'scheme:view');
    if (denied) return denied;
    const result = await client.query(
      `${schemeSelect} where s.id = $1 and s.tenant_id = $2 limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Scheme not found');
    return Response.json({ data: mapSchemeRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'scheme:manage');
    if (denied) return denied;
    try {
      const body = schemeSchema.parse(await request.json());
      if (await codeExists(client, 'schemes', tenantId, body.code, id)) {
        return conflict('A scheme with this code already exists');
      }
      if (body.companyId && !(await companyBelongsToTenant(client, body.companyId, tenantId))) {
        return notFound('Company not found');
      }
      const result = await client.query(
        `update schemes
         set code = $3, name = $4, description = $5, company_id = $6, scheme_type = $7,
             funding_source = $8, company_share_pct = $9, priority = $10, stackable = $11,
             apply_discount = $12, start_date = $13, end_date = $14, budget_amount = $15,
             status = $16, updated_by = $17, updated_at = now()
         where id = $1 and tenant_id = $2
         returning id`,
        [
          id, tenantId, body.code, body.name, body.description ?? null, body.companyId ?? null,
          body.schemeType, body.fundingSource, body.companySharePct, body.priority,
          body.stackable, body.applyDiscount, body.startDate, body.endDate ?? null,
          body.budgetAmount ?? null, body.status, userId,
        ],
      );
      if (!result.rows[0]) return notFound('Scheme not found');
      return Response.json({ data: { id } });
    } catch (e) {
      const res = validationError(e);
      if (res) return res;
      throw e;
    }
  });
}
