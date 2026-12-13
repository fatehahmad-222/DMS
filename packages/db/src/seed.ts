import { Client } from 'pg';
import { seedDemo } from './seed/demo.js';

export interface SeedResult {
  message: string;
  skipped: boolean;
  counts?: Record<string, number>;
}

export async function runSeed(databaseUrl: string, options: { ifEmptyOnly?: boolean } = {}): Promise<SeedResult> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const existing = await client.query<{ count: string }>('select count(*)::text as count from tenants');
    const empty = existing.rows[0]?.count === '0';
    if (!empty && options.ifEmptyOnly) {
      return { message: 'demo data already present', skipped: true };
    }
    const result = await seedDemo(client);
    const skipped = result.message.includes('already present');
    return { message: result.message, skipped, counts: result.counts };
  } finally {
    await client.end();
  }
}
