import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE } from '@/lib/auth';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    return Response.json({ data: { user } });
  } catch {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Session is invalid or has expired' } }, { status: 401 });
  }
}
