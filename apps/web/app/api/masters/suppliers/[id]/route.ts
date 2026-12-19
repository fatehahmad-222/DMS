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

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'supplier:view');
    if (denied) return denied;
    const result = await client.query(
      `${selectColumns} where id = $1 and tenant_id = $2 and deleted_at is null limit 1`,
      [id, tenantId],
    );
    if (!result.rows[0]) return notFound('Supplier not found');
    return Response.json({ data: mapRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, 'supplier:manage');
    if (denied) return denied;
    try {
      const body = supplierSchema.parse(await request.json());
      if (await codeExists(client, 'suppliers', tenantId, body.code, id)) {
        return conflict('A supplier with this code already exists');
      }
      const result = await client.query(
        `update suppliers
         set code = $1, name = $2, contact_person = $3, phone = $4, email = $5, ntn = $6,
             address = $7, payment_terms_days = $8, status = $9, updated_by = $10, updated_at = now()
         where id = $11 and tenant_id = $12 and deleted_at is null
         returning id`,
        [
          body.code, body.name, body.contactPerson ?? null, body.phone ?? null, body.email ?? null,
          body.ntn ?? null, body.address ?? null, body.paymentTermsDays ?? 0, body.status, userId,
          id, tenantId,
        ],
      );
      if (!result.rows[0]) return notFound('Supplier not found');
      return Response.json({ data: { id, code: body.code } });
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
    const denied = denyPermission(permissions, 'supplier:manage');
    if (denied) return denied;
    const result = await client.query(
      `update suppliers set deleted_at = now(), updated_by = $1
       where id = $2 and tenant_id = $3 and deleted_at is null returning id`,
      [userId, id, tenantId],
    );
    if (!result.rows[0]) return notFound('Supplier not found');
    return Response.json({ data: { id } });
  });
}
