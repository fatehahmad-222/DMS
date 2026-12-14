import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    const result = await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const [sales, collections, retailers] = await Promise.all([
        client.query<{ month: string; invoices: number; total: string }>(
          `select date_trunc('month', invoice_date)::date as month, count(*)::int as invoices,
                  coalesce(sum(total), 0)::text as total
           from invoices where tenant_id = $1 and status = 'posted'
             and invoice_date >= (current_date - interval '6 months')
           group by 1 order by 1`, [tenantId]),
        client.query<{ month: string; receipts: number; total: string }>(
          `select date_trunc('month', receipt_date)::date as month, count(*)::int as receipts,
                  coalesce(sum(amount), 0)::text as total
           from receipts where tenant_id = $1 and status = 'posted'
             and receipt_date >= (current_date - interval '6 months')
           group by 1 order by 1`, [tenantId]),
        client.query<{ code: string; name: string; balance: string }>(
          `select r.code, r.name, coalesce(sum(i.balance), 0)::text as balance
           from retailers r
           left join invoices i on i.retailer_id = r.id and i.status = 'posted'
           where r.tenant_id = $1 and r.deleted_at is null
           group by r.id, r.code, r.name
           order by balance desc limit 10`, [tenantId]),
      ]);

      return {
        monthlySales: sales.rows.map((row) => ({ month: row.month, invoices: row.invoices, total: row.total })),
        monthlyCollections: collections.rows.map((row) => ({ month: row.month, receipts: row.receipts, total: row.total })),
        topRetailers: retailers.rows.map((row) => ({ code: row.code, name: row.name, balance: row.balance })),
      };
    });

    return Response.json({ data: result });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
