import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';

function parseListQuery(raw: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 1));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const raw: Record<string, unknown> = {};
    searchParams.forEach((value, key) => { raw[key] = value; });
    const q = parseListQuery(raw);

    return withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const countResult = await client.query<{ total: number }>(
        'select count(*)::int as total from staff where tenant_id = $1 and deleted_at is null', [tenantId],
      );
      const rows = await client.query(
        'select id, code, full_name, role_type, is_active from staff where tenant_id = $1 and deleted_at is null order by full_name asc limit $2 offset $3',
        [tenantId, q.pageSize, q.offset],
      );

      return Response.json({
        data: rows.rows.map((row: any) => ({ id: row.id, code: row.code, fullName: row.full_name, roleType: row.role_type, isActive: row.is_active })),
        meta: { page: q.page, pageSize: q.pageSize, total: countResult.rows[0]?.total ?? 0 },
      });
    });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
