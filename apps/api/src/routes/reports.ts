import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { errors } from '@dms/shared';
import { query, runWithDbContext } from '../db.js';

export function registerReportsRoutes(app: FastifyInstance): void {
  app.get(
    '/api/v1/reports',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');

      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const [sales, collections, topRetailers] = await Promise.all([
            query(
              `select date_trunc('month', invoice_date)::date as month,
                       count(*)::int as invoices,
                       coalesce(sum(total), 0)::text as total
               from invoices
               where tenant_id = $1 and status = 'posted'
                 and invoice_date >= (current_date - interval '6 months')
               group by 1 order by 1`,
              [tenantId],
            ),
            query(
              `select date_trunc('month', receipt_date)::date as month,
                       count(*)::int as receipts,
                       coalesce(sum(amount), 0)::text as total
               from receipts
               where tenant_id = $1 and status = 'posted'
                 and receipt_date >= (current_date - interval '6 months')
               group by 1 order by 1`,
              [tenantId],
            ),
            query(
              `select r.code, r.name, coalesce(sum(i.balance), 0)::text as balance
               from retailers r
               left join invoices i on i.retailer_id = r.id and i.status = 'posted'
               where r.tenant_id = $1 and r.deleted_at is null
               group by r.id, r.code, r.name
               order by balance desc limit 10`,
              [tenantId],
            ),
          ]);

          return {
            data: {
              monthlySales: sales.rows.map((row) => ({
                month: row.month,
                invoices: row.invoices,
                total: row.total,
              })),
              monthlyCollections: collections.rows.map((row) => ({
                month: row.month,
                receipts: row.receipts,
                total: row.total,
              })),
              topRetailers: topRetailers.rows.map((row) => ({
                code: row.code,
                name: row.name,
                balance: row.balance,
              })),
            },
          };
        },
      );
    },
  );
}

