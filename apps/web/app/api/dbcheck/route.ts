import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
export async function GET() {
  try {
    const t = await query(`select to_regclass('public.users') as users, to_regclass('public.tenants') as tenants`);
    const c = await query(`select count(*)::int as n from users where lower(email) like '%demo.dms'`);
    return NextResponse.json({ tables: t.rows[0], demoUsers: c.rows[0].n });
  } catch (e:any) {
    return NextResponse.json({ err: e.code||String(e), msg: e.message||String(e) }, { status: 500 });
  }
}
