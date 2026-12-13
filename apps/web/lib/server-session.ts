import type { ListMeta } from '@dms/shared';
import { cookies } from 'next/headers';
import type { AuthUser } from '@dms/shared';
import { API_ORIGIN } from './constants';
import { SESSION_COOKIE } from './i18n';

interface ApiEnvelope<T> {
  data: T;
  meta?: ListMeta;
}

async function sessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

export async function serverApiGet<T>(
  path: string,
  init?: { method?: string; body?: string },
): Promise<ApiEnvelope<T> | null> {
  const token = await sessionToken();
  if (!token) return null;

  const response = await fetch(`${API_ORIGIN}${path}`, {
    method: init?.method ?? 'GET',
    body: init?.body,
    headers: {
      cookie: `${SESSION_COOKIE}=${token}`,
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
    },
    cache: 'no-store',
  });

  if (response.status === 401) return null;
  if (!response.ok) {
    throw new Error(`API request failed: ${response.status} ${path}`);
  }

  return (await response.json()) as ApiEnvelope<T>;
}

export async function getSessionUser(): Promise<AuthUser | null> {
  try {
    const result = await serverApiGet<{ user: AuthUser }>('/api/v1/auth/me');
    return result?.data.user ?? null;
  } catch {
    return null;
  }
}
