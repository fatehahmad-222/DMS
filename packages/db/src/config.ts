import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));

export function findRepoRoot(start = here): string {
  let current = path.resolve(start);
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(path.join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

export const repoRoot = findRepoRoot();
dotenv.config({ path: path.join(repoRoot, '.env'), quiet: true });

function resolveDataDir(value: string | undefined): string {
  const raw = value || path.join('.data', 'pg');
  return path.isAbsolute(raw) ? raw : path.join(repoRoot, raw);
}

export const dbConfig = {
  mode: process.env.DMS_DB_MODE ?? 'embedded',
  embeddedPort: Number(process.env.EMBEDDED_PG_PORT ?? 54329),
  embeddedDataDir: resolveDataDir(process.env.EMBEDDED_PG_DATA),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres:password@localhost:54329/dms',
  migrationsDir: path.join(repoRoot, 'supabase', 'migrations'),
  seedFile: path.join(repoRoot, 'supabase', 'seed.sql'),
  root: repoRoot,
} as const;

export function packageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    return String(pkg.version ?? '0.0.0');
  } catch {
    return '0.0.0';
  }
}
