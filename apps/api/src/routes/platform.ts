import type { FastifyInstance } from 'fastify';
import type { QueryResultRow } from 'pg';
import { z } from 'zod';
import {
  errors,
  metaFor,
  parseListQuery,
  sortClause,
  type TenantSummary,
} from '@dms/shared';
import { query, runWithDbContext, withTransaction } from '../db.js';
import { recordAudit } from '../services/audit.js';

interface TenantRow extends QueryResultRow {
  id: string;
  code: string;
  name: string;
  currency: string;
  locale: string;
  status: string;
  plan_id: string | null;
  plan_name: string | null;
  plan_code: string | null;
  trial_ends_at: Date | string | null;
  created_at: Date | string;
  user_count: number;
  invoices_this_month: number;
  storage_bytes: string;
}

interface PlanRow extends QueryResultRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price_monthly: string;
  currency: string;
  limits: Record<string, unknown>;
  features: Record<string, unknown>;
  is_active: boolean;
  sort_order: number;
}

const tenantSelect = `
  select t.id, t.code, t.name, t.currency, t.locale, t.status,
         t.plan_id, p.name as plan_name, p.code as plan_code,
         t.trial_ends_at, t.created_at,
         (select count(*)::int from users u
           where u.tenant_id = t.id and u.deleted_at is null) as user_count,
         (select count(*)::int from invoices i
           where i.tenant_id = t.id
             and i.invoice_date >= date_trunc('month', current_date)::date) as invoices_this_month,
         coalesce((select sum(f.size_bytes) from files f
           where f.tenant_id = t.id and f.deleted_at is null), 0)::bigint as storage_bytes
  from tenants t
  left join plans p on p.id = t.plan_id
`;

const tenantStatusSchema = z.object({
  status: z.enum(['trial', 'active', 'suspended', 'cancelled']),
  reason: z.string().trim().max(500).optional(),
});

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toTenant(row: TenantRow): TenantSummary {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    currency: row.currency,
    locale: row.locale,
    status: row.status,
    planId: row.plan_id,
    planName: row.plan_name,
    planCode: row.plan_code,
    trialEndsAt: iso(row.trial_ends_at),
    createdAt: iso(row.created_at) ?? undefined,
    usage: {
      users: row.user_count,
      invoicesThisMonth: row.invoices_this_month,
      storageMb: Math.round(Number(row.storage_bytes) / (1024 * 1024)),
    },
  };
}

async function getTenant(id: string): Promise<TenantSummary> {
  const result = await query<TenantRow>(`${tenantSelect} where t.id = $1 and t.deleted_at is null`, [id]);
  const row = result.rows[0];
  if (!row) throw errors.notFound('Tenant');
  return toTenant(row);
}

export function registerPlatformRoutes(app: FastifyInstance): void {
  const guard = app.requirePlatformAdmin;

  app.get('/api/v1/platform/tenants', { preHandler: guard }, async (request) => {
    return await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
      const list = parseListQuery(request.query as Record<string, unknown>);
      const conditions = ['t.deleted_at is null'];
      const values: unknown[] = [];

      if (list.search) {
        values.push(`%${list.search}%`);
        conditions.push(`(t.name ilike $${values.length} or t.code ilike $${values.length})`);
      }
      const status = typeof list.filters.status === 'string' ? list.filters.status : undefined;
      if (status && ['trial', 'active', 'suspended', 'cancelled'].includes(status)) {
        values.push(status);
        conditions.push(`t.status = $${values.length}`);
      }

      const where = conditions.join(' and ');
      const countResult = await query<{ total: number }>(
        `select count(*)::int as total from tenants t where ${where}`,
        values,
      );
      const order = sortClause(
        list.sort,
        {
          name: 't.name',
          code: 't.code',
          status: 't.status',
          createdAt: 't.created_at',
        },
        't.created_at desc',
      );
      const rows = await query<TenantRow>(
        `${tenantSelect} where ${where} order by ${order} limit $${values.length + 1} offset $${values.length + 2}`,
        [...values, list.pageSize, list.offset],
      );

      const total = countResult.rows[0]?.total ?? 0;
      return {
        data: rows.rows.map(toTenant),
        meta: metaFor(total, list.page, list.pageSize),
      };
    });
  });

  app.get('/api/v1/platform/tenants/:id', { preHandler: guard }, async (request) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    return await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
      return { data: await getTenant(params.id) };
    });
  });

  app.patch('/api/v1/platform/tenants/:id/status', { preHandler: guard }, async (request) => {
    return await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = tenantStatusSchema.parse(request.body);
      const auth = request.auth;

      const updated = await withTransaction(
        async (client) => {
          const current = await client.query<{ status: string; name: string }>(
            'select status, name from tenants where id = $1 and deleted_at is null for update',
            [params.id],
          );
          const before = current.rows[0];
          if (!before) throw errors.notFound('Tenant');

          await client.query('update tenants set status = $1, updated_at = now() where id = $2', [
            body.status,
            params.id,
          ]);
          if (body.status === 'suspended' || body.status === 'cancelled') {
            await client.query(
              'update user_sessions set revoked_at = now() where tenant_id = $1 and revoked_at is null',
              [params.id],
            );
          }
          await recordAudit(client, {
            tenantId: null,
            userId: auth?.id ?? null,
            action: 'tenant.status_changed',
            entityType: 'tenant',
            entityId: params.id,
            before: { status: before.status },
            after: { status: body.status, reason: body.reason ?? null },
            ip: request.ip,
            userAgent: request.headers['user-agent'],
            requestId: request.id,
          });
          return before;
        },
        { tenantId: null, platformAdmin: true },
      );

      return { data: { ...(await getTenant(params.id)), previousStatus: updated.status } };
    });
  });

  app.get('/api/v1/platform/plans', { preHandler: guard }, async () => {
    return await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
      const result = await query<PlanRow>(
        `select id, code, name, description, price_monthly, currency, limits, features, is_active, sort_order
         from plans order by sort_order, name`,
      );
      return {
        data: result.rows.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          description: row.description,
          priceMonthly: row.price_monthly,
          currency: row.currency,
          limits: row.limits,
          features: row.features,
          isActive: row.is_active,
          sortOrder: row.sort_order,
        })),
      };
    });
  });
}
