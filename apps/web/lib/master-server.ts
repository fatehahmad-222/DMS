import { z } from 'zod';
import type { PoolClient } from 'pg';

export const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export const optionalText = z.preprocess(emptyToNull, z.string().trim().nullable().optional());
export const optionalEmail = z.preprocess(
  emptyToNull,
  z.union([z.string().trim().email('Invalid email'), z.null()]).optional(),
);
export const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
export const optionalDate = z.preprocess(
  emptyToNull,
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date').nullable().optional(),
);

export const requiredDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date');

export const optionalNumber = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.coerce.number().nonnegative().nullable().optional(),
);

export const optionalInt = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.coerce.number().int().nonnegative().nullable().optional(),
);

export function validationError(error: unknown): Response | null {
  if (error instanceof z.ZodError) {
    return Response.json(
      { error: { code: 'VALIDATION_ERROR', message: error.errors[0]?.message ?? 'Validation failed' } },
      { status: 400 },
    );
  }
  return null;
}

export function conflict(message: string): Response {
  return Response.json({ error: { code: 'CONFLICT', message } }, { status: 409 });
}

export function notFound(message: string): Response {
  return Response.json({ error: { code: 'NOT_FOUND', message } }, { status: 404 });
}

export async function codeExists(
  client: PoolClient,
  table: 'companies' | 'suppliers' | 'staff' | 'warehouses' | 'price_lists' | 'schemes' | 'categories',
  tenantId: string,
  code: string,
  excludeId?: string,
): Promise<boolean> {
  const values: unknown[] = [tenantId, code];
  let sql = `select count(*)::text as count from ${table} where tenant_id = $1 and lower(code) = lower($2)`;
  if (table !== 'schemes') sql += ' and deleted_at is null';
  if (excludeId) {
    values.push(excludeId);
    sql += ` and id <> $${values.length}`;
  }
  const result = await client.query<{ count: string }>(sql, values);
  return result.rows[0]?.count !== '0';
}

export async function branchBelongsToTenant(client: PoolClient, branchId: string, tenantId: string) {
  const result = await client.query<{ id: string }>(
    'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null',
    [branchId, tenantId],
  );
  return Boolean(result.rows[0]);
}

export async function companyBelongsToTenant(client: PoolClient, companyId: string, tenantId: string) {
  const result = await client.query<{ id: string }>(
    'select id from companies where id = $1 and tenant_id = $2 and deleted_at is null',
    [companyId, tenantId],
  );
  return Boolean(result.rows[0]);
}

export function dateOnly(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export const staffSelect = `select id, code, full_name, designation, role_type, phone, email,
       branch_id, join_date, address, is_active
  from staff`;

export function mapStaffRow(row: any) {
  return {
    id: row.id,
    code: row.code,
    fullName: row.full_name,
    designation: row.designation ?? '',
    roleType: row.role_type,
    phone: row.phone ?? '',
    email: row.email ?? '',
    branchId: row.branch_id ?? '',
    joinDate: dateOnly(row.join_date),
    address: row.address ?? '',
    isActive: Boolean(row.is_active),
  };
}
