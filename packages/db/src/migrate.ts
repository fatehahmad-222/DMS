import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { dbConfig } from './config.js';

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

const LOCAL_INIT = `
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'rls_tester') then
    create role rls_tester nologin;
  end if;
end $$;
grant usage on schema public to rls_tester;
grant select, insert, update, delete on all tables in schema public to rls_tester;
grant usage, select on all sequences in schema public to rls_tester;
`;

function checksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

export function migrationFiles(): { name: string; sql: string; hash: string }[] {
  const files = readdirSync(dbConfig.migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  return files.map((file) => {
    const sql = readFileSync(path.join(dbConfig.migrationsDir, file), 'utf8');
    return { name: file, sql, hash: checksum(sql) };
  });
}

export async function runMigrations(databaseUrl: string, options: { localInit?: boolean } = {}): Promise<MigrationResult> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const result: MigrationResult = { applied: [], skipped: [] };
  try {
    await client.query(`
      create table if not exists _dms_migrations (
        filename text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )
    `);
    const existing = await client.query<{ filename: string; checksum: string }>(
      'select filename, checksum from _dms_migrations',
    );
    const applied = new Map(existing.rows.map((row) => [row.filename, row.checksum]));

    for (const file of migrationFiles()) {
      if (applied.has(file.name)) {
        if (applied.get(file.name) !== file.hash) {
          throw new Error(
            `Migration ${file.name} changed after being applied. Reset the local database or add a new migration.`,
          );
        }
        result.skipped.push(file.name);
        continue;
      }
      await client.query('begin');
      try {
        await client.query(file.sql);
        await client.query(
          'insert into _dms_migrations (filename, checksum) values ($1, $2)',
          [file.name, file.hash],
        );
        await client.query('commit');
        result.applied.push(file.name);
      } catch (error) {
        await client.query('rollback');
        throw new Error(`Migration ${file.name} failed: ${(error as Error).message}`, { cause: error });
      }
    }

    if (options.localInit) {
      await client.query(LOCAL_INIT);
    }
  } finally {
    await client.end();
  }
  return result;
}

export async function applySeedSql(databaseUrl: string): Promise<void> {
  const sql = readFileSync(dbConfig.seedFile, 'utf8');
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('begin');
    await client.query(sql);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

export async function dropAll(databaseUrl: string): Promise<void> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('begin');
    await client.query(`
      do $$
      declare r record;
      begin
        for r in select tablename from pg_tables where schemaname = 'public'
        loop
          execute format('drop table if exists public.%I cascade', r.tablename);
        end loop;
        for r in select viewname from pg_views where schemaname = 'public'
        loop
          execute format('drop view if exists public.%I cascade', r.viewname);
        end loop;
        for r in select matviewname from pg_matviews where schemaname = 'public'
        loop
          execute format('drop materialized view if exists public.%I cascade', r.matviewname);
        end loop;
        for r in select proname, pg_get_function_identity_arguments(p.oid) as args
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname not like 'pg_%'
                 and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
        loop
          execute format('drop function if exists public.%I(%s) cascade', r.proname, r.args);
        end loop;
      end $$;
    `);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}
