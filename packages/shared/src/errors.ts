export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'CREDIT_LIMIT_EXCEEDED'
  | 'INSUFFICIENT_STOCK'
  | 'PERIOD_LOCKED'
  | 'INVALID_STATE'
  | 'RATE_LIMITED'
  | 'IDEMPOTENCY_MISMATCH'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const errors = {
  validation: (message = 'Validation failed', details?: unknown) =>
    new AppError('VALIDATION_ERROR', message, 400, details),
  unauthenticated: (message = 'Authentication required') => new AppError('UNAUTHENTICATED', message, 401),
  forbidden: (message = 'You do not have permission to perform this action') =>
    new AppError('FORBIDDEN', message, 403),
  notFound: (entity = 'Resource') => new AppError('NOT_FOUND', `${entity} not found`, 404),
  conflict: (message: string, details?: unknown) => new AppError('CONFLICT', message, 409, details),
  creditLimit: (message = 'Credit limit exceeded', details?: unknown) =>
    new AppError('CREDIT_LIMIT_EXCEEDED', message, 422, details),
  stock: (message = 'Insufficient stock', details?: unknown) =>
    new AppError('INSUFFICIENT_STOCK', message, 422, details),
  periodLocked: (message = 'Accounting period is closed') => new AppError('PERIOD_LOCKED', message, 422),
  invalidState: (message: string) => new AppError('INVALID_STATE', message, 422),
  rateLimited: (message = 'Too many requests') => new AppError('RATE_LIMITED', message, 429),
  idempotency: (message = 'Idempotency key reused with a different request') =>
    new AppError('IDEMPOTENCY_MISMATCH', message, 409),
  internal: (message = 'Internal server error') => new AppError('INTERNAL_ERROR', message, 500),
};

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export function toErrorBody(error: unknown, requestId?: string): ApiErrorBody {
  if (error instanceof AppError) {
    return { error: { code: error.code, message: error.message, details: error.details, requestId } };
  }
  return {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId,
    },
  };
}
