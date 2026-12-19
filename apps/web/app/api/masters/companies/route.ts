import { z } from 'zod';
import { denyPermission, paginated, parseListQuery, searchParamsToObject, tenantApi } from '@/lib/api-helpers';
import {
  codeExists,
  conflict,
  optionalEmail,
  optionalInt,
  optionalText,
  validationError,
} from '@/lib/master-server';

const companySchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  shortName: optionalText,
  contactPerson: optionalText,
  phone: optionalText,
  email: optionalEmail,
  ntn: optionalText,
  strn: optionalText,
  address: optionalText,
  city: optionalText,
  territory: optionalText,
  paymentTermsDays: optionalInt,
  claimDeadlineDays: optionalInt,
  creditLimitGiven: z.coerce.number().nonnegative().default(0),
  status: z.enum(['active', 'inactive']).default('active'),
});

const selectColumns = `select id, code, name, short_name, contact_person, phone, email, ntn, strn,
       address, city, territory, payment_terms_days, claim_deadline_days, credit_limit_given,
       balance, status
  from companies`;

function mapRow(row: any) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    shortName: row.short_name ?? '',
    contactPerson: row.contact_person ?? '',
    phone: row.phone ?? '',
    email: row.email ?? '',
    ntn: row.ntn ?? '',
    strn: row.strn ?? '',
    address: row.address ?? '',
    city: row.city ?? '',
    territory: row.territory ?? '',
    paymentTermsDays: row.payment_terms_days ?? 0,
    claimDeadlineDays: row.claim_deadline_days ?? 0,
    creditLimitGiven: Number(row.credit_limit_given ?? 0),
    balance: Number(row.balance ?? 0),
    status: row.status,
  };
}

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'company:view');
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
      `select count(*)::int as total from companies where ${where}`,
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
    const denied = denyPermission(permissions, 'company:manage');
    if (denied) return denied;
    try {
      const body = companySchema.parse(await request.json());
      if (await codeExists(client, 'companies', tenantId, body.code)) {
        return conflict('A company with this code already exists');
      }
      const result = await client.query<{ id: string }>(
        `insert into companies (tenant_id, code, name, short_name, contact_person, phone, email, ntn, strn,
             address, city, territory, payment_terms_days, claim_deadline_days, credit_limit_given, status, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         returning id`,
        [
          tenantId, body.code, body.name, body.shortName ?? null, body.contactPerson ?? null,
          body.phone ?? null, body.email ?? null, body.ntn ?? null, body.strn ?? null,
          body.address ?? null, body.city ?? null, body.territory ?? null,
          body.paymentTermsDays ?? 0, body.claimDeadlineDays ?? 30, body.creditLimitGiven, body.status, userId,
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
