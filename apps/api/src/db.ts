import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { config } from './config.js';

export interface DbContext {
  tenantId: string | null;
  platformAdmin: boolean;
}

export const dbContextStorage = new AsyncLocalStorage<DbContext>();

export function getDbContext(): DbContext | undefined {
  return dbContextStorage.getStore();
}

export function runWithDbContext<T>(ctx: DbContext, fn: () => Promise<T>): Promise<T> {
  return dbContextStorage.run(ctx, fn);
}

export const pool = new Pool({
  connectionString: config.databaseUrl,
  application_name: 'dms-api',
  max: config.databasePoolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: config.databaseSsl
    ? { rejectUnauthorized: config.databaseSslRejectUnauthorized }
    : undefined,
});

pool.on('error', (error) => {
  console.error('idle database client error', error);
});

const defaultCtx: DbContext = { tenantId: null, platformAdmin: false };

function ctxValues(ctx: DbContext): [string, string] {
  return [ctx.tenantId ?? '', String(ctx.platformAdmin ?? false)];
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  const ctx = getDbContext() ?? defaultCtx;
  const client = await pool.connect();
  try {
    // Set Row Level Security context for this query so policies keyed on
    // current_tenant_id() / is_platform_admin() are enforced for dms_api.
    await client.query(
      "select set_config('app.tenant_id',$1,false), set_config('app.platform_admin',$2,false)",
      ctxValues(ctx),
    );
    return await client.query<T>(text, values);
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(
  handler: (client: PoolClient) => Promise<T>,
  ctx?: DbContext,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    if (ctx) {
      // LOCAL so the GUCs auto-clear on commit/rollback.
      await client.query("set_config('app.tenant_id',$1,true)", [ctx.tenantId ?? '']);
      await client.query("set_config('app.platform_admin',$2,true)", [String(ctx.platformAdmin ?? false)]);
    }
    const result = await handler(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabase(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = performance.now();
  try {
    await query('select 1');
    return { ok: true, latencyMs: Math.round(performance.now() - start) };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      error: error instanceof Error ? error.message : 'database unavailable',
    };
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
