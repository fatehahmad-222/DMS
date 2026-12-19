import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const organizationSchema = z.object({
  name: z.string().trim().min(1, 'Organization name is required'),
  legalName: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  ntn: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  strn: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  email: z.preprocess(
    emptyToNull,
    z.union([z.string().trim().email('Invalid email'), z.null()]).optional(),
  ),
  phone: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  city: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  currency: z.string().trim().min(1).max(10),
  timezone: z.string().trim().min(1).max(100),
});

function mapRow(row: any) {
  return {
    name: row.name,
    legalName: row.legal_name ?? '',
    ntn: row.ntn ?? '',
    strn: row.strn ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    address: row.address ?? '',
    city: row.city ?? '',
    currency: row.currency,
    timezone: row.timezone,
    country: row.country,
    status: row.status,
    code: row.code,
  };
}

export async function GET() {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'settings:view');
    if (denied) return denied;
    const result = await client.query(
      `select code, name, legal_name, ntn, strn, email, phone, address, city, country, currency, timezone, status
       from tenants where id = $1 and deleted_at is null limit 1`,
      [tenantId],
    );
    if (!result.rows[0]) {
      return Response.json({ error: { code: 'NOT_FOUND', message: 'Organization not found' } }, { status: 404 });
    }
    return Response.json({ data: mapRow(result.rows[0]) });
  });
}

export async function PATCH(request: Request) {
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'settings:manage');
    if (denied) return denied;
    try {
      const body = organizationSchema.parse(await request.json());
      const result = await client.query(
        `update tenants
         set name = $2, legal_name = $3, ntn = $4, strn = $5, email = $6, phone = $7,
             address = $8, city = $9, currency = $10, timezone = $11, updated_at = now()
         where id = $1 and deleted_at is null
         returning code, name, legal_name, ntn, strn, email, phone, address, city, country, currency, timezone, status`,
        [
          tenantId, body.name, body.legalName ?? null, body.ntn ?? null, body.strn ?? null,
          body.email ?? null, body.phone ?? null, body.address ?? null, body.city ?? null,
          body.currency, body.timezone,
        ],
      );
      if (!result.rows[0]) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Organization not found' } }, { status: 404 });
      }
      return Response.json({ data: mapRow(result.rows[0]) });
    } catch (e: any) {
      if (e instanceof z.ZodError) {
        return Response.json(
          { error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } },
          { status: 400 },
        );
      }
      throw e;
    }
  });
}
