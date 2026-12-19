import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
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
    usedAmount: Number(row.used_amount ?? 0),
    status: row.status,
  };
}

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'scheme:view');
    if (denied) return denied;
    const q = parseListQuery(searchParamsToObject(request));
    const values: unknown[] = [tenantId];
    const conditions = ['s.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(s.code ilike $${values.length} or s.name ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query<{ total: number }>(
      `select count(*)::int as total from schemes s where ${where}`,
      values,
    );
    const rows = await client.query(
      `${schemeSelect} where ${where} order by s.name asc limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(rows.rows.map(mapSchemeRow), count.rows[0]?.total ?? 0, q);
  });
}

export async function POST(request: Request) {
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'scheme:manage');
    if (denied) return denied;
    try {
      const body = schemeSchema.parse(await request.json());
      if (await codeExists(client, 'schemes', tenantId, body.code)) {
        return conflict('A scheme with this code already exists');
      }
      if (body.companyId && !(await companyBelongsToTenant(client, body.companyId, tenantId))) {
        return notFound('Company not found');
      }
      const result = await client.query<{ id: string }>(
        `insert into schemes (tenant_id, company_id, code, name, description, scheme_type,
             funding_source, company_share_pct, priority, stackable, apply_discount,
             start_date, end_date, budget_amount, status, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         returning id`,
        [
          tenantId, body.companyId ?? null, body.code, body.name, body.description ?? null,
          body.schemeType, body.fundingSource, body.companySharePct, body.priority,
          body.stackable, body.applyDiscount, body.startDate, body.endDate ?? null,
          body.budgetAmount ?? null, body.status, userId,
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
