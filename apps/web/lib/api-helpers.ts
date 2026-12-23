import { cookies } from 'next/headers';
import type { PoolClient } from 'pg';
import { canAny } from '@dms/shared';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';

export function forbidden(message = 'You do not have permission to do this'): Response {
  return Response.json({ error: { code: 'FORBIDDEN', message } }, { status: 403 });
}

export function denyPermission(granted: string[], required: string | string[]): Response | null {
  const list = Array.isArray(required) ? required : [required];
  return canAny(granted, list) ? null : forbidden();
}

export interface ListQuery {
  page: number;
  pageSize: number;
  offset: number;
  search?: string;
  sort: string;
  sortRecent: boolean;
}

export function parseListQuery(raw: Record<string, unknown>, defaultSort = 'created_at desc'): ListQuery {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 1));
  const q = typeof raw.search === 'string' && raw.search.trim()
    ? raw.search.trim()
    : typeof raw.q === 'string' && raw.q.trim()
      ? raw.q.trim()
      : undefined;
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search: q,
    sort: raw.sort === 'recent' ? defaultSort : defaultSort,
    sortRecent: raw.sort === 'recent',
  };
}

export function searchParamsToObject(request: Request): Record<string, unknown> {
  const { searchParams } = new URL(request.url);
  const raw: Record<string, unknown> = {};
  searchParams.forEach((value, key) => { raw[key] = value; });
  return raw;
}

export interface TenantContext {
  userId: string;
  tenantId: string;
  isPlatformAdmin: boolean;
  permissions: string[];
  roleCodes: string[];
}

export async function tenantApi(
  handler: (client: PoolClient, ctx: TenantContext) => Promise<Response>,
): Promise<Response> {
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
      return handler(client, {
        userId: user.id,
        tenantId,
        isPlatformAdmin: user.isPlatformAdmin,
        permissions: user.permissions,
        roleCodes: (user as any).roleCodes ?? (user as any).roles ?? [],
      });
    });
  } catch (e) {
    console.error('[api] request failed', e);
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}

export function paginated(
  rows: unknown[],
  total: number,
  q: ListQuery,
) {
  return Response.json({ data: rows, meta: { page: q.page, pageSize: q.pageSize, total } });
}
