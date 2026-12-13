import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AuthUser } from '@dms/shared';
import { canAny, errors } from '@dms/shared';
import { authenticateToken } from '../auth/service.js';
import { SESSION_COOKIE, extractSessionToken } from '../auth/session.js';
import { runWithDbContext } from '../db.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthUser | null;
    sessionId: string | null;
  }

  interface FastifyInstance {
    requireAuth(request: FastifyRequest): Promise<void>;
    requirePermission(required: string | string[]): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requirePlatformAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  }
}

function tokenFromRequest(request: FastifyRequest): string | undefined {
  const cookie = request.cookies[SESSION_COOKIE];
  if (cookie) return cookie;
  return extractSessionToken(request.headers);
}

export function registerAuth(app: FastifyInstance): void {
  app.decorateRequest('auth', null);
  app.decorateRequest('sessionId', null);

  app.decorate('requireAuth', async (request: FastifyRequest): Promise<void> => {
    if (request.auth) return;
    const token = tokenFromRequest(request);
    if (!token) throw errors.unauthenticated();
    // Authenticate as platform admin so the session/user lookup works across
    // tenants; the route handler then re-scopes RLS to the actual tenant.
    const result = await runWithDbContext({ tenantId: null, platformAdmin: true }, async () => {
      return await authenticateToken(token);
    });
    request.auth = result.user;
    request.sessionId = result.sessionId;
  });

  app.decorate(
    'requirePermission',
    (required: string | string[]) =>
      async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
        await app.requireAuth(request);
        const permissions = request.auth?.permissions ?? [];
        const needed = Array.isArray(required) ? required : [required];
        if (!canAny(permissions, needed)) throw errors.forbidden();
      },
  );

  app.decorate(
    'requirePlatformAdmin',
    async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
      await app.requireAuth(request);
      if (!request.auth?.isPlatformAdmin) throw errors.forbidden();
    },
  );
}

export { tokenFromRequest };
