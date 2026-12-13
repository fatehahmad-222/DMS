import type { FastifyInstance } from 'fastify';
import type { QueryResultRow } from 'pg';
import { z } from 'zod';
import { errors } from '@dms/shared';
import { query, runWithDbContext } from '../db.js';

const retailerBodySchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  ownerName: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  email: z.string().email().optional().nullable(),
  routeId: z.string().uuid().optional().nullable(),
  outletClass: z.enum(['A', 'B', 'C']).default('C'),
  creditLimit: z.coerce.number().nonnegative().default(0),
  creditDays: z.coerce.number().int().nonnegative().default(0),
  status: z.enum(['pending', 'active', 'blocked']).default('active'),
});

interface ListQuery {
  page: number;
  pageSize: number;
  offset: number;
  search?: string;
}

function parseListQuery(raw: Record<string, unknown>): ListQuery {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 1));
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search:
      typeof raw.search === 'string' && raw.search.trim() ? raw.search.trim() : undefined,
  };
}

async function listRows<T extends QueryResultRow>(
  tenantId: string,
  table: string,
  { page, pageSize, offset, search }: ListQuery,
  selectCols: string,
  orderBy = 'created_at desc',
  extraWhere = '',
  extraValues: unknown[] = [],
) {
  const conditions = ['tenant_id = $1', 'deleted_at is null'];
  const values: unknown[] = [tenantId];
  let idx = 1;
  if (search) {
    idx += 1;
    values.push(`%${search}%`);
    conditions.push(`(code ilike $${idx} or name ilike $${idx})`);
  }
  if (extraWhere) {
    conditions.push(extraWhere);
    values.push(...extraValues);
  }
  const where = conditions.join(' and ');
  const countResult = await query<{ total: number }>(
    `select count(*)::int as total from ${table} where ${where}`,
    values,
  );
  const rows = await query<T>(
    `select ${selectCols} from ${table} where ${where} order by ${orderBy} limit $${values.length + 1} offset $${values.length + 2}`,
    [...values, pageSize, offset],
  );
  return { data: rows.rows, total: countResult.rows[0]?.total ?? 0, page, pageSize };
}

export function registerMastersRoutes(app: FastifyInstance): void {
  app.get(
    '/api/v1/masters/retailers',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');
      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const raw = request.query as Record<string, unknown>;
          const q = parseListQuery(raw);
          const result = await listRows(
            tenantId,
            'retailers',
            q,
            'id, code, name, owner_name, phone, email, route_id, outlet_class, credit_limit, credit_days, status, balance',
            'name asc',
          );
          return {
            data: result.data.map((row) => ({
              id: row.id,
              code: row.code,
              name: row.name,
              ownerName: row.owner_name ?? null,
              phone: row.phone ?? null,
              email: row.email ?? null,
              routeId: row.route_id ?? null,
              outletClass: row.outlet_class,
              creditLimit: Number(row.credit_limit ?? 0),
              creditDays: row.credit_days ?? 0,
              status: row.status,
              balance: Number(row.balance ?? 0),
            })),
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        },
      );
    },
  );

  app.post(
    '/api/v1/masters/retailers',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');

      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const body = retailerBodySchema.parse(request.body);

          const existing = await query<{ count: string }>(
            'select count(*)::text as count from retailers where tenant_id = $1 and lower(code) = lower($2) and deleted_at is null',
            [tenantId, body.code],
          );
          if (existing.rows[0]?.count !== '0') throw errors.conflict('A retailer with this code already exists');

          const routeResult = body.routeId
            ? await query<{ id: string }>(
                'select id from routes where id = $1 and tenant_id = $2 and deleted_at is null',
                [body.routeId, tenantId],
              )
            : { rows: [] };
          if (body.routeId && !routeResult.rows[0]) throw errors.notFound('Route');

          const result = await query<{ id: string }>(
            `insert into retailers (tenant_id, code, name, owner_name, phone, email, route_id,
                 outlet_class, credit_limit, credit_days, status, created_by, updated_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
             returning id`,
            [
              tenantId,
              body.code,
              body.name,
              body.ownerName ?? null,
              body.phone ?? null,
              body.email ?? null,
              body.routeId ?? null,
              body.outletClass,
              body.creditLimit,
              body.creditDays,
              body.status,
              auth.id,
            ],
          );
          return { data: { id: result.rows[0].id, code: body.code } };
        },
      );
    },
  );

  app.get(
    '/api/v1/masters/products',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');
      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const q = parseListQuery(request.query as Record<string, unknown>);
          const result = await listRows(
            tenantId,
            'products',
            q,
            'id, code, name, trade_price, status',
            'name asc',
          );
          return {
            data: result.data.map((row) => ({
              id: row.id,
              code: row.code,
              name: row.name,
              tradePrice: Number(row.trade_price ?? 0),
              status: row.status,
            })),
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        },
      );
    },
  );

  app.get(
    '/api/v1/masters/branches',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');
      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const q = parseListQuery(request.query as Record<string, unknown>);
          const result = await listRows(
            tenantId,
            'branches',
            q,
            'id, code, name',
            'name asc',
          );
          return {
            data: result.data.map((row) => ({ id: row.id, code: row.code, name: row.name })),
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        },
      );
    },
  );

  app.get(
    '/api/v1/masters/warehouses',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');
      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const q = parseListQuery(request.query as Record<string, unknown>);
          const result = await listRows(
            tenantId,
            'warehouses',
            q,
            'id, code, name',
            'name asc',
          );
          return {
            data: result.data.map((row) => ({ id: row.id, code: row.code, name: row.name })),
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        },
      );
    },
  );

  app.get(
    '/api/v1/masters/routes',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');
      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const q = parseListQuery(request.query as Record<string, unknown>);
          const result = await listRows(
            tenantId,
            'routes',
            q,
            'id, code, name',
            'name asc',
          );
          return {
            data: result.data.map((row) => ({ id: row.id, code: row.code, name: row.name })),
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        },
      );
    },
  );

  app.get(
    '/api/v1/masters/staff',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');
      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const q = parseListQuery(request.query as Record<string, unknown>);
          const result = await listRows(
            tenantId,
            'staff',
            q,
            'id, code, full_name, role_type, is_active',
            'full_name asc',
          );
          return {
            data: result.data.map((row) => ({
              id: row.id,
              code: row.code,
              fullName: row.full_name,
              roleType: row.role_type,
              isActive: row.is_active,
            })),
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        },
      );
    },
  );
}

