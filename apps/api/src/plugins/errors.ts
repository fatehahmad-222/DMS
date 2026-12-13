import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError, errors, toErrorBody, zodDetails } from '@dms/shared';

interface DatabaseError {
  code?: string;
  detail?: string;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (reply.sent) return;
    const requestId = request.id;

    if (error instanceof ZodError) {
      return reply.status(400).send(toErrorBody(errors.validation('Validation failed', zodDetails(error)), requestId));
    }

    if (error instanceof AppError) {
      if (error.statusCode >= 500) request.log.error({ err: error, requestId }, 'request failed');
      return reply.status(error.statusCode).send(toErrorBody(error, requestId));
    }

    const fastifyError = error as { statusCode?: number; validation?: unknown };
    const statusCode = typeof fastifyError.statusCode === 'number' ? fastifyError.statusCode : 500;
    if (statusCode === 429) {
      return reply.status(429).send(toErrorBody(errors.rateLimited(), requestId));
    }

    const databaseError = error as DatabaseError;
    if (databaseError.code === '23505') {
      return reply
        .status(409)
        .send(toErrorBody(errors.conflict('A record with the same unique values already exists'), requestId));
    }
    if (databaseError.code === '23503') {
      return reply
        .status(409)
        .send(toErrorBody(errors.conflict('This record is referenced by other data'), requestId));
    }
    if (databaseError.code === '23502') {
      return reply
        .status(400)
        .send(toErrorBody(errors.validation('A required value is missing'), requestId));
    }
    if (
      databaseError.code === '22P02' ||
      databaseError.code === '22007' ||
      databaseError.code === '22008' ||
      fastifyError.validation
    ) {
      return reply
        .status(400)
        .send(toErrorBody(errors.validation('Invalid request value'), requestId));
    }

    request.log.error({ err: error, requestId }, 'unhandled request error');
    return reply.status(500).send(toErrorBody(errors.internal(), requestId));
  });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send(toErrorBody(errors.notFound('Route'), request.id)),
  );
}
