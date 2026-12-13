import type { FastifyInstance } from 'fastify';
import type { QueryResultRow } from 'pg';
import { errors, type DashboardInvoice, type DashboardSummary } from '@dms/shared';
import { query, runWithDbContext } from '../db.js';

interface SummaryRow extends QueryResultRow {
  retailers: number;
  products: number;
  sales_today: string;
  sales_this_month: string;
  receivables: string;
  stock_value: string;
  draft_invoices: number;
  overdue_invoices: number;
  out_of_stock: number;
}

interface RecentInvoiceRow extends QueryResultRow {
  id: string;
  invoice_no: string;
  invoice_date: Date | string;
  retailer_name: string;
  total: string;
  balance: string;
  status: string;
}

const summarySql = `
  select
    (select count(*)::int from retailers
      where tenant_id = $1 and deleted_at is null) as retailers,
    (select count(*)::int from products
      where tenant_id = $1 and deleted_at is null) as products,
    (select coalesce(sum(total), 0)::text from invoices
      where tenant_id = $1 and status = 'posted' and invoice_date = current_date) as sales_today,
    (select coalesce(sum(total), 0)::text from invoices
      where tenant_id = $1 and status = 'posted'
        and invoice_date >= date_trunc('month', current_date)::date) as sales_this_month,
    (select coalesce(sum(balance), 0)::text from invoices
      where tenant_id = $1 and status = 'posted') as receivables,
    (select coalesce(sum(qty * avg_cost), 0)::text from stock_balances
      where tenant_id = $1) as stock_value,
    (select count(*)::int from invoices
      where tenant_id = $1 and status = 'draft') as draft_invoices,
    (select count(*)::int from invoices
      where tenant_id = $1 and status = 'posted' and balance > 0
        and due_date < current_date) as overdue_invoices,
    (select count(*)::int from (
       select product_id from stock_balances
       where tenant_id = $1
       group by product_id
       having sum(qty - reserved_qty) <= 0
     ) out) as out_of_stock
`;

function isoDate(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function registerDashboardRoutes(app: FastifyInstance): void {
  app.get('/api/v1/dashboard/summary', { preHandler: app.requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw errors.unauthenticated();
    const tenantId = auth.tenantId;
    if (!tenantId) throw errors.forbidden('An organization context is required for this dashboard');

    const ctx = { tenantId, platformAdmin: auth.isPlatformAdmin };
    return await runWithDbContext(ctx, async () => {
      const [summaryResult, recentResult] = await Promise.all([
        query<SummaryRow>(summarySql, [tenantId]),
        query<RecentInvoiceRow>(
          `select i.id, i.invoice_no, i.invoice_date, r.name as retailer_name,
                  i.total::text, i.balance::text, i.status
           from invoices i
           join retailers r on r.id = i.retailer_id
           where i.tenant_id = $1
           order by i.invoice_date desc, i.created_at desc
           limit 6`,
          [tenantId],
        ),
      ]);
      const row = summaryResult.rows[0];
      if (!row) throw errors.notFound('Dashboard');

      const recentInvoices: DashboardInvoice[] = recentResult.rows.map((invoice) => ({
        id: invoice.id,
        invoiceNo: invoice.invoice_no,
        invoiceDate: isoDate(invoice.invoice_date),
        retailerName: invoice.retailer_name,
        total: invoice.total,
        balance: invoice.balance,
        status: invoice.status,
      }));

      const summary: DashboardSummary = {
        retailers: row.retailers,
        products: row.products,
        salesToday: row.sales_today,
        salesThisMonth: row.sales_this_month,
        receivables: row.receivables,
        stockValue: row.stock_value,
        draftInvoices: row.draft_invoices,
        overdueInvoices: row.overdue_invoices,
        outOfStock: row.out_of_stock,
        recentInvoices,
      };

      return { data: summary };
    });
  });
}
