import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env'), quiet: true });

const poolOptions = {
  application_name: 'dms-web-api',
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : undefined,
};

export const pool = new Pool({ ...poolOptions, connectionString: process.env.DATABASE_URL });
export const adminPool = new Pool({ ...poolOptions, connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });

pool.on('error', (error: Error) => {
  console.error('idle database client error', error);
});

adminPool.on('error', (error: Error) => {
  console.error('idle admin database client error', error);
});

export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  return pool.query<T>(text, values);
}

export function queryAdmin<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  return adminPool.query<T>(text, values);
}

export async function withTransaction<T>(handler: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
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

export async function closePool(): Promise<void> {
  await Promise.all([pool.end(), adminPool.end()]);
}
