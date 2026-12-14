import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { authenticateToken, SESSION_COOKIE } from '@/lib/auth';

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      await authenticateToken(token);
    } catch {
      // Logout is idempotent
    }
  }

  const response = NextResponse.json({ data: { success: true } });
  response.cookies.set(SESSION_COOKIE, '', {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0,
  });
  return response;
}
