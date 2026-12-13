import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { dbConfig } from './config.js';

let embedded: EmbeddedPostgres | null = null;
let owned = false;

export interface EmbeddedOptions {
  dataDir?: string;
  port?: number;
  database?: string;
  onLog?: (message: string) => void;
}

function databaseNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/^\//, '') || 'dms';
  } catch {
    return 'dms';
  }
}

export function embeddedUrl(port: number, database: string): string {
  return `postgres://postgres:password@localhost:${port}/${database}`;
}

async function databaseExists(client: Client, database: string): Promise<boolean> {
  const result = await client.query('select 1 from pg_database where datname = $1', [database]);
  return (result.rowCount ?? 0) > 0;
}

async function serverReachable(port: number): Promise<boolean> {
  const client = new Client({
    connectionString: embeddedUrl(port, 'postgres'),
    connectionTimeoutMillis: 1200,
  });
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function ensureRemoteDatabase(port: number, database: string): Promise<void> {
  const client = new Client({ connectionString: embeddedUrl(port, 'postgres') });
  await client.connect();
  try {
    if (!(await databaseExists(client, database))) {
      await client.query(`create database ${JSON.stringify(database).replace(/"/g, '"')}`);
    }
  } finally {
    await client.end();
  }
}

export async function startEmbedded(options: EmbeddedOptions = {}): Promise<string> {
  const dataDir = options.dataDir ?? dbConfig.embeddedDataDir;
  const port = options.port ?? dbConfig.embeddedPort;
  const database = options.database ?? databaseNameFromUrl(dbConfig.databaseUrl);
  mkdirSync(path.dirname(dataDir), { recursive: true });

  if (embedded) {
    return embeddedUrl(port, database);
  }

  if (await serverReachable(port)) {
    owned = false;
    await ensureRemoteDatabase(port, database);
    return embeddedUrl(port, database);
  }

  embedded = new EmbeddedPostgres({
    databaseDir: dataDir,
    port,
    user: 'postgres',
    password: 'password',
    authMethod: 'scram-sha-256',
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'timezone=UTC', '-c', 'max_connections=120'],
    onLog: options.onLog ?? (() => undefined),
    onError: (err) => {
      if (options.onLog) options.onLog(String(err));
      else console.error(err);
    },
  });

  const initialized = existsSync(path.join(dataDir, 'PG_VERSION'));
  if (!initialized) {
    await embedded.initialise();
  }
  await embedded.start();
  owned = true;

  const admin = embedded.getPgClient('postgres', 'localhost');
  await admin.connect();
  try {
    if (!(await databaseExists(admin, database))) {
      await embedded.createDatabase(database);
    }
  } finally {
    await admin.end();
  }

  return embeddedUrl(port, database);
}

export async function stopEmbedded(): Promise<void> {
  if (!embedded || !owned) return;
  try {
    await embedded.stop();
  } finally {
    embedded = null;
    owned = false;
  }
}

export function isEmbeddedRunning(): boolean {
  return embedded !== null;
}
