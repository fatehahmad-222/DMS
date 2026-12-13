import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dbConfig } from './config.js';
import { startEmbedded, stopEmbedded } from './embedded.js';
import { applySeedSql, dropAll, migrationFiles, runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

const command = process.argv[2] ?? 'dev';

async function ensureDatabase(): Promise<string> {
  if (dbConfig.mode === 'embedded') {
    return startEmbedded();
  }
  return dbConfig.databaseUrl;
}

async function migrate(url: string): Promise<void> {
  const result = await runMigrations(url, { localInit: dbConfig.mode === 'embedded' });
  if (result.applied.length) {
    for (const file of result.applied) console.log(`applied ${file}`);
  } else {
    console.log('database is up to date');
  }
}

async function dev(): Promise<void> {
  const url = await ensureDatabase();
  process.env.DATABASE_URL = url;
  console.log(`embedded postgres ready at ${url}`);
  await migrate(url);
  await applySeedSql(url);
  const result = await runSeed(url, { ifEmptyOnly: true });
  console.log(result.message);
  console.log('database running. Press Ctrl+C to stop.');
  let closed = false;
  const shutdown = async () => {
    if (closed) return;
    closed = true;
    await stopEmbedded();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await new Promise(() => undefined);
}

async function main(): Promise<void> {
  if (command === 'dev') {
    await dev();
    return;
  }
  const url = await ensureDatabase();
  if (command === 'migrate') {
    await migrate(url);
  } else if (command === 'seed') {
    await migrate(url);
    await applySeedSql(url);
    const result = await runSeed(url);
    console.log(result.message);
  } else if (command === 'reset') {
    await dropAll(url);
    await migrate(url);
    await applySeedSql(url);
    const result = await runSeed(url);
    console.log(result.message);
  } else if (command === 'snapshot') {
    const exportDir = path.join(dbConfig.root, 'supabase', 'export');
    mkdirSync(exportDir, { recursive: true });
    const parts = [
      '-- DMS consolidated schema snapshot. Generated from supabase/migrations.',
      ...migrationFiles().map((file) => `-- ${file.name}\n${readFileSync(path.join(dbConfig.migrationsDir, file.name), 'utf8')}`),
      '-- supabase/seed.sql\n' + readFileSync(dbConfig.seedFile, 'utf8'),
    ];
    const out = path.join(exportDir, 'dms_schema.sql');
    writeFileSync(out, parts.join('\n\n'));
    console.log(`wrote ${out}`);
  } else {
    console.error(`unknown command: ${command}`);
    process.exitCode = 1;
  }
  await stopEmbedded();
}

main().catch(async (error) => {
  console.error(error);
  await stopEmbedded();
  process.exit(1);
});
