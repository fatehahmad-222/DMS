import type { FastifyInstance } from 'fastify';
import { changePasswordSchema, errors, loginSchema } from '@dms/shared';
import { changePassword, login, logout } from '../auth/service.js';
import { clearSessionCookie, setSessionCookie } from '../auth/cookie.js';
import { tokenFromRequest } from '../plugins/auth.js';
import { runWithDbContext } from '../db.js';

export function registerAuthRoutes(app: FastifyInstance): void {
  app.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const body = loginSchema.parse(request.body);
      return await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
        const result = await login(body.email, body.password, {
          ip: request.ip,
          userAgent: request.headers['user-agent'],
        });
        setSessionCookie(reply, result.token);
        return reply.send({ data: { user: result.user } });
      });
    },
  );

  app.post('/api/v1/auth/logout', async (request, reply) => {
    await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
      await logout(tokenFromRequest(request));
    });
    clearSessionCookie(reply);
    return reply.send({ data: { success: true } });
  });

  app.get('/api/v1/auth/me', { preHandler: app.requireAuth }, async (request) => {
    return { data: { user: request.auth } };
  });

  app.post('/api/v1/auth/change-password', { preHandler: app.requireAuth }, async (request) => {
    const body = changePasswordSchema.parse(request.body);
    const auth = request.auth;
    if (!auth || !request.sessionId) {
      throw errors.unauthenticated();
    }
    const ctx = { tenantId: auth.tenantId, platformAdmin: auth.isPlatformAdmin };
    return await runWithDbContext(ctx, async () => {
      await changePassword({
        userId: auth.id,
        sessionId: request.sessionId!,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      });
      return { data: { success: true } };
    });
  });
}
