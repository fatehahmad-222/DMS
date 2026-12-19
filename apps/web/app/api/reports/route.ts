import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const denied = denyPermission(user.permissions, 'report:view');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    const result = await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const [sales, collections, retailers, outstanding] = await Promise.all([
        client.query<{ month: string; count: number; total: string }>(
          `select to_char(date_trunc('month', invoice_date), 'YYYY-MM') as month, count(*)::int as count,
                  coalesce(sum(total), 0)::text as total
           from invoices where tenant_id = $1 and status = 'posted'
             and invoice_date >= (date_trunc('month', current_date) - interval '5 months')::date
           group by 1 order by 1`, [tenantId]),
        client.query<{ month: string; count: number; total: string }>(
          `select to_char(date_trunc('month', receipt_date), 'YYYY-MM') as month, count(*)::int as count,
                  coalesce(sum(amount), 0)::text as total
           from receipts where tenant_id = $1 and status = 'posted'
             and receipt_date >= (date_trunc('month', current_date) - interval '5 months')::date
           group by 1 order by 1`, [tenantId]),
        client.query<{ code: string; name: string; balance: string }>(
          `select r.code, r.name, coalesce(sum(i.balance), 0)::text as balance
           from retailers r
           join invoices i on i.retailer_id = r.id and i.status = 'posted'
           where r.tenant_id = $1 and r.deleted_at is null
           group by r.id, r.code, r.name
           having coalesce(sum(i.balance), 0) > 0
           order by coalesce(sum(i.balance), 0) desc
           limit 10`, [tenantId]),
        client.query<{ total: string; retailers: number }>(
          `select coalesce(sum(balance), 0)::text as total, count(distinct retailer_id)::int as retailers
           from invoices
           where tenant_id = $1 and status = 'posted' and balance > 0`, [tenantId]),
      ]);

      return {
        monthlySales: sales.rows.map((row) => ({ month: row.month, count: Number(row.count), total: row.total })),
        monthlyCollections: collections.rows.map((row) => ({ month: row.month, count: Number(row.count), total: row.total })),
        topRetailers: retailers.rows.map((row) => ({ code: row.code, name: row.name, balance: row.balance })),
        outstandingTotal: outstanding.rows[0]?.total ?? '0',
        retailersWithBalance: outstanding.rows[0]?.retailers ?? 0,
      };
    });

    return Response.json({ data: result });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
