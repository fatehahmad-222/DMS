import { Client } from 'pg';
import { startEmbedded, stopEmbedded } from './embedded.js';
import { runMigrations } from './migrate.js';

const url = await startEmbedded();
await runMigrations(url, { localInit: true });
const c = new Client({ connectionString: url });
await c.connect();
async function ensureTenant(code: string, name: string): Promise<string> {
  const found = await c.query<{ id: string }>('select id from tenants where code = $1', [code]);
  if (found.rows[0]) {
    await c.query('select provision_tenant($1)', [found.rows[0].id]);
    return found.rows[0].id;
  }
  const created = await c.query<{ id: string }>(
    "insert into tenants (code,name,status,plan_id) values ($1,$2,'active',(select id from plans where code='growth')) returning id",
    [code, name],
  );
  const id = created.rows[0]!.id;
  await c.query('select provision_tenant($1)', [id]);
  return id;
}
try {
  const tables = await c.query<{ n: string }>(
    "select count(*)::text n from pg_tables where schemaname='public'",
  );
  console.log('tables', tables.rows[0]?.n);
  const t1 = await ensureTenant('check', 'Check Distribution');
  const t2 = await ensureTenant('check2', 'Other Distribution');

  for (const q of [
    'select count(*)::text n from roles where tenant_id=$1',
    'select count(*)::text n from ledger_accounts where tenant_id=$1',
    'select count(*)::text n from tax_groups where tenant_id=$1',
    'select count(*)::text n from number_series where tenant_id=$1',
    'select count(*)::text n from branches where tenant_id=$1',
    'select count(*)::text n from warehouses where tenant_id=$1',
    'select count(*)::text n from role_permissions rp join roles r on r.id=rp.role_id where r.tenant_id=$1',
  ]) {
    const r = await c.query<{ n: string }>(q, [t1]);
    console.log(q.split(' from ')[1]?.split(' ')[0], r.rows[0]?.n);
  }

  await c.query('begin');
  await c.query('set local role rls_tester');
  await c.query('select set_config($1,$2,true)', ['app.tenant_id', t1]);
  const roles = await c.query<{ n: string }>('select count(*)::text n from roles');
  const coa = await c.query<{ n: string }>('select count(*)::text n from ledger_accounts');
  const cross = await c.query<{ n: string }>(
    'select count(*)::text n from ledger_accounts where tenant_id = $1',
    [t2],
  );
  console.log('rls roles visible', roles.rows[0]?.n, 'coa visible', coa.rows[0]?.n, 'cross visible', cross.rows[0]?.n);
  let blocked = false;
  try {
    await c.query(
      "insert into ledger_accounts (tenant_id, code, name, account_type) values ($1,'HACK','Hack','asset')",
      [t2],
    );
  } catch {
    blocked = true;
  }
  console.log('cross-tenant insert blocked', blocked);
  await c.query('rollback');
} finally {
  await c.end();
  await stopEmbedded();
}
