import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';
import { query } from '@/lib/db';
import { errors } from '@dms/shared';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user, sessionId } = await authenticateToken(token);
    const denied = denyPermission(user.permissions, 'dashboard:view');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required for this dashboard' } }, { status: 403 });
    }

    const result = await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const [summaryResult, recentResult] = await Promise.all([
        client.query<{
          retailers: number; products: number; sales_today: string; sales_this_month: string;
          receivables: string; stock_value: string; draft_invoices: number; overdue_invoices: number; out_of_stock: number;
        }>(`
          select
            (select count(*)::int from retailers where tenant_id = $1 and deleted_at is null) as retailers,
            (select count(*)::int from products where tenant_id = $1 and deleted_at is null) as products,
            (select coalesce(sum(total), 0)::text from invoices where tenant_id = $1 and status = 'posted' and invoice_date = current_date) as sales_today,
            (select coalesce(sum(total), 0)::text from invoices where tenant_id = $1 and status = 'posted' and invoice_date >= date_trunc('month', current_date)::date) as sales_this_month,
            (select coalesce(sum(balance), 0)::text from invoices where tenant_id = $1 and status = 'posted') as receivables,
            (select coalesce(sum(qty * avg_cost), 0)::text from stock_balances where tenant_id = $1) as stock_value,
            (select count(*)::int from invoices where tenant_id = $1 and status = 'draft') as draft_invoices,
            (select count(*)::int from invoices where tenant_id = $1 and status = 'posted' and balance > 0 and due_date < current_date) as overdue_invoices,
            (select count(*)::int from (
               select product_id from stock_balances where tenant_id = $1 group by product_id having sum(qty - reserved_qty) <= 0
             ) out) as out_of_stock
        `, [tenantId]),
        client.query<{
          id: string; invoice_no: string; invoice_date: Date | string; retailer_name: string; total: string; balance: string; status: string;
        }>(
          `select i.id, i.invoice_no, i.invoice_date, r.name as retailer_name, i.total::text, i.balance::text, i.status
           from invoices i
           join retailers r on r.id = i.retailer_id
           where i.tenant_id = $1
           order by i.invoice_date desc, i.created_at desc
           limit 6`, [tenantId]),
      ]);

      const row = summaryResult.rows[0];
      if (!row) throw errors.notFound('Dashboard');

      const recentInvoices = recentResult.rows.map((invoice) => ({
        id: invoice.id,
        invoiceNo: invoice.invoice_no,
        invoiceDate: invoice.invoice_date instanceof Date ? invoice.invoice_date.toISOString().slice(0, 10) : String(invoice.invoice_date).slice(0, 10),
        retailerName: invoice.retailer_name,
        total: invoice.total,
        balance: invoice.balance,
        status: invoice.status,
      }));

      return {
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
    });

    return Response.json({ data: result });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
