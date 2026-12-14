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
    if (!user.isPlatformAdmin) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } }, { status: 403 });
    }

    const result = await withTenantClient({ tenantId: null, platformAdmin: true }, async (client) => {
      const rows = await client.query(
        'select id, code, name, description, price_monthly, currency, limits, features, is_active, sort_order from plans order by sort_order, name',
      );
      return rows.rows.map((row: any) => ({
        id: row.id, code: row.code, name: row.name, description: row.description,
        priceMonthly: row.price_monthly, currency: row.currency, limits: row.limits,
        features: row.features, isActive: row.is_active, sortOrder: row.sort_order,
      }));
    });

    return Response.json({ data: result });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
