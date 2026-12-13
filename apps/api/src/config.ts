import { z } from 'zod';
import { dbConfig } from '@dms/db';

const booleanish = z.preprocess((value) => {
  if (typeof value === 'string') {
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  }
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().trim().min(1).default('DMS'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().trim().min(1).default('0.0.0.0'),
  API_ORIGIN: z.string().url().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().optional(),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  AUTH_MODE: z.enum(['local', 'supabase']).default('local'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECURE: booleanish.optional(),
  COOKIE_DOMAIN: z.string().trim().optional(),
  DATABASE_URL: z.string().trim().min(1).optional(),
  DATABASE_SSL: booleanish.default(false),
  DATABASE_SSL_REJECT_UNAUTHORIZED: booleanish.default(true),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
});

const parsed = envSchema.parse(process.env);

if (parsed.NODE_ENV === 'production') {
  if (parsed.AUTH_SECRET.startsWith('dev-only')) {
    throw new Error('AUTH_SECRET must be changed before running in production');
  }
  if (!parsed.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE must be true in production');
  }
}

if (parsed.AUTH_MODE !== 'local') {
  throw new Error(`AUTH_MODE ${parsed.AUTH_MODE} is not implemented yet; use local`);
}

const extraOrigins = (parsed.CORS_ORIGINS ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

export const config = {
  env: parsed.NODE_ENV,
  isProduction: parsed.NODE_ENV === 'production',
  appName: parsed.APP_NAME,
  appUrl: parsed.APP_URL,
  host: parsed.API_HOST,
  port: parsed.API_PORT,
  apiOrigin: parsed.API_ORIGIN,
  corsOrigins: Array.from(new Set([parsed.APP_URL, parsed.API_ORIGIN, ...extraOrigins])),
  logLevel: parsed.LOG_LEVEL,
  authSecret: parsed.AUTH_SECRET,
  sessionTtlDays: parsed.SESSION_TTL_DAYS,
  cookieSecure: parsed.COOKIE_SECURE ?? parsed.NODE_ENV === 'production',
  cookieDomain: parsed.COOKIE_DOMAIN || undefined,
  databaseUrl: parsed.DATABASE_URL ?? dbConfig.databaseUrl,
  databaseSsl: parsed.DATABASE_SSL,
  databaseSslRejectUnauthorized: parsed.DATABASE_SSL_REJECT_UNAUTHORIZED,
  databasePoolMax: parsed.DATABASE_POOL_MAX,
  repoRoot: dbConfig.root,
} as const;
