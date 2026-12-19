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

const supplierSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  contactPerson: optionalText,
  phone: optionalText,
  email: optionalEmail,
  ntn: optionalText,
  address: optionalText,
  paymentTermsDays: optionalInt,
  status: z.enum(['active', 'inactive']).default('active'),
});

const selectColumns = `select id, code, name, contact_person, phone, email, ntn, address,
       payment_terms_days, balance, status
  from suppliers`;

function mapRow(row: any) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    contactPerson: row.contact_person ?? '',
    phone: row.phone ?? '',
    email: row.email ?? '',
    ntn: row.ntn ?? '',
    address: row.address ?? '',
    paymentTermsDays: row.payment_terms_days ?? 0,
    balance: Number(row.balance ?? 0),
    status: row.status,
  };
}

export async function GET(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'supplier:view');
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
      `select count(*)::int as total from suppliers where ${where}`,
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
    const denied = denyPermission(permissions, 'supplier:manage');
    if (denied) return denied;
    try {
      const body = supplierSchema.parse(await request.json());
      if (await codeExists(client, 'suppliers', tenantId, body.code)) {
        return conflict('A supplier with this code already exists');
      }
      const result = await client.query<{ id: string }>(
        `insert into suppliers (tenant_id, code, name, contact_person, phone, email, ntn, address,
             payment_terms_days, status, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
         returning id`,
        [
          tenantId, body.code, body.name, body.contactPerson ?? null, body.phone ?? null,
          body.email ?? null, body.ntn ?? null, body.address ?? null,
          body.paymentTermsDays ?? 0, body.status, userId,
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
