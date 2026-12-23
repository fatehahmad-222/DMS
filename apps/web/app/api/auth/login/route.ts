import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/password';
import { queryAdmin } from '@/lib/db';
import { authenticateToken, hashToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { errors } from '@dms/shared';

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export async function POST(request: Request) {
  try {
    const body = loginSchema.parse(await request.json());

    const result = await queryAdmin<{ id: string; tenant_id: string | null; password_hash: string | null; status: string; is_platform_admin: boolean }>(
      `select u.id, u.tenant_id, u.password_hash, u.status, u.is_platform_admin
       from users u
       where lower(u.email) = lower($1) and u.deleted_at is null
       limit 1`,
      [body.email.trim()],
    );
    const row = result.rows[0];

    const passwordValid = row ? verifyPassword(body.password, row.password_hash ?? '') : false;
    if (!row || !passwordValid) {
    return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid email or password' } }, { status: 401 });
    }
    if (row.status !== 'active') {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'This account is disabled.' } }, { status: 403 });
    }

    const tenantId = row.is_platform_admin ? null : row.tenant_id;
    if (!row.is_platform_admin) {
      const tenantResult = await queryAdmin<{ status: string }>(
        'select status from tenants where id = $1 and deleted_at is null',
        [tenantId],
      );
      if (tenantResult.rows[0]?.status === 'suspended' || tenantResult.rows[0]?.status === 'cancelled') {
        return Response.json({ error: { code: 'FORBIDDEN', message: 'This organization is suspended.' } }, { status: 403 });
      }
    }

    const { token, sessionId } = await withTenantClient(
      { tenantId, platformAdmin: row.is_platform_admin },
      async (client) => {
        const { randomUUID } = await import('node:crypto');
        const sessionId = randomUUID();
        const issuedAt = Math.floor(Date.now() / 1000);
        const expiresAt = new Date((issuedAt + 30 * 86_400) * 1000);
        const { SignJWT } = await import('jose');
        const token = await new SignJWT({ sid: sessionId, tid: tenantId })
          .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
          .setSubject(row.id)
          .setIssuer('dms')
          .setAudience('dms-api')
          .setIssuedAt(issuedAt)
          .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
          .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));

        await client.query(
          `insert into user_sessions (id, user_id, tenant_id, token_hash, ip, user_agent)
           values ($1,$2,$3,$4,$5,$6)`,
          [sessionId, row.id, row.tenant_id, hashToken(token), request.headers.get('x-forwarded-for') ?? null, request.headers.get('user-agent') ?? null],
        );
        await client.query('update users set last_login_at = now() where id = $1', [row.id]);

        return { token, sessionId };
      },
    );

    const response = NextResponse.json({ data: { user: { id: row.id, email: body.email, tenantId: tenantId ?? '' } } });
    response.cookies.set(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 30 * 86_400,
    });
    return response;
  } catch (error) {
    console.error('login failed', error);
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid email or password' } }, { status: 401 });
  }
}
