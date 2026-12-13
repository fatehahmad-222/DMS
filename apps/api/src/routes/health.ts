import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { checkDatabase } from '../db.js';

const startedAt = Date.now();

export function registerHealthRoutes(app: FastifyInstance): void {
  const handler = async (_request: FastifyRequest, reply: FastifyReply) => {
    const database = await checkDatabase();
    const body = {
      data: {
        status: database.ok ? 'ok' : 'degraded',
        service: 'dms-api',
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        database: {
          status: database.ok ? 'ok' : 'down',
          latencyMs: database.latencyMs,
        },
      },
    };
    return reply.status(database.ok ? 200 : 503).send(body);
  };

  app.get('/health', handler);
  app.get('/api/v1/health', handler);
}
