import type { ListMeta } from '@dms/shared';
import { cookies, headers } from 'next/headers';
import type { AuthUser } from '@dms/shared';
import { SESSION_COOKIE } from './i18n';

interface ApiEnvelope<T> {
  data: T;
  meta?: ListMeta;
}

async function sessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

async function baseUrl(): Promise<string> {
  const store = await headers();
  const host = store.get('x-forwarded-host') ?? store.get('host');
  const proto = store.get('x-forwarded-proto') ?? 'http';
  if (host) return `${proto}://${host}`;
  const configured = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, '');
  return 'http://localhost:3000';
}

export async function serverApiGet<T>(
  path: string,
  init?: { method?: string; body?: string },
): Promise<ApiEnvelope<T> | null> {
  const token = await sessionToken();
  if (!token) return null;

  const url = `${await baseUrl()}${path}`;
  const response = await fetch(url, {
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
    const result = await serverApiGet<{ user: AuthUser }>('/api/auth/me');
    return result?.data.user ?? null;
  } catch {
    return null;
  }
}
