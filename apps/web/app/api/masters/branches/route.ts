import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';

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
    const denied = denyPermission(user.permissions, ['company:view', 'settings:view']);
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const raw: Record<string, unknown> = {};
    searchParams.forEach((value, key) => { raw[key] = value; });
    const q = parseListQuery(raw);

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const countResult = await client.query<{ total: number }>(
        'select count(*)::int as total from branches where tenant_id = $1 and deleted_at is null', [tenantId],
      );
      const rows = await client.query(
        'select id, code, name from branches where tenant_id = $1 and deleted_at is null order by name asc limit $2 offset $3',
        [tenantId, q.pageSize, q.offset],
      );

      return Response.json({
        data: rows.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
        meta: { page: q.page, pageSize: q.pageSize, total: countResult.rows[0]?.total ?? 0 },
      });
    });
  } catch {
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
