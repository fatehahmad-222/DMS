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

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const [companies, brands, categories, taxGroups] = await Promise.all([
        client.query(
          'select id, code, name from companies where tenant_id = $1 and deleted_at is null order by name asc',
          [tenantId],
        ),
        client.query(
          'select id, code, name, company_id from brands where tenant_id = $1 and deleted_at is null order by name asc',
          [tenantId],
        ),
        client.query(
          'select id, code, name from categories where tenant_id = $1 and deleted_at is null order by name asc',
          [tenantId],
        ),
        client.query(
          'select id, code, name, rate from tax_groups where tenant_id = $1 and deleted_at is null order by name asc',
          [tenantId],
        ),
      ]);

      return Response.json({
        data: {
          companies: companies.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
          brands: brands.rows.map((row: any) => ({
            id: row.id, code: row.code, name: row.name, companyId: row.company_id ?? null,
          })),
          categories: categories.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
          taxGroups: taxGroups.rows.map((row: any) => ({
            id: row.id, code: row.code, name: row.name, rate: Number(row.rate ?? 0),
          })),
        },
      });
    });
  } catch (e) {
    console.error('[products] lookups failed', e);
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
