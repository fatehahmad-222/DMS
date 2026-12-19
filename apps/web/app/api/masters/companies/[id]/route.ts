import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import {
  codeExists,
  conflict,
  notFound,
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

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'company:view');
    if (denied) return denied;
    const result = await client.query(
      `${selectColumns} where id = $1 and tenant_id = $2 and deleted_at is null limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Company not found');
    return Response.json({ data: mapRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'company:manage');
    if (denied) return denied;
    try {
      const body = companySchema.parse(await request.json());
      if (await codeExists(client, 'companies', tenantId, body.code, id)) {
        return conflict('A company with this code already exists');
      }
      const result = await client.query(
        `update companies
         set code = $3, name = $4, short_name = $5, contact_person = $6, phone = $7, email = $8,
             ntn = $9, strn = $10, address = $11, city = $12, territory = $13,
             payment_terms_days = $14, claim_deadline_days = $15, credit_limit_given = $16,
             status = $17, updated_by = $18, updated_at = now()
         where id = $1 and tenant_id = $2 and deleted_at is null
         returning id`,
        [
          id, tenantId, body.code, body.name, body.shortName ?? null, body.contactPerson ?? null,
          body.phone ?? null, body.email ?? null, body.ntn ?? null, body.strn ?? null,
          body.address ?? null, body.city ?? null, body.territory ?? null,
          body.paymentTermsDays ?? 0, body.claimDeadlineDays ?? 30, body.creditLimitGiven,
          body.status, userId,
        ],
      );
      if (!result.rows[0]) return notFound('Company not found');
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
    const denied = denyPermission(permissions, 'company:manage');
    if (denied) return denied;
    const result = await client.query(
      `update companies set deleted_at = now(), updated_by = $3, updated_at = now()
       where id = $1 and tenant_id = $2 and deleted_at is null returning id`,
      [id, tenantId, userId],
    );
    if (!result.rows[0]) return notFound('Company not found');
    return Response.json({ data: { id } });
  });
}
