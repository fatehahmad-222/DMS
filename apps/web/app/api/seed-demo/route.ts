import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { randomBytes, scryptSync } from 'node:crypto';

function hashPassword(password: string, salt?: string): string {
  const saltHex = salt ?? randomBytes(16).toString('hex');
  const derived = scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
  return `scrypt$${saltHex}$${derived.toString('hex')}`;
}

export async function POST(request: Request) {
  const secret = request.headers.get('x-seed-secret');
  if (!secret || secret !== process.env.SEED_DEMO_SECRET) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const password = 'Demo@12345';
  const hash = hashPassword(password);
  const emails = ['owner@demo.dms','gm@demo.dms','accounts@demo.dms','store@demo.dms','supervisor@demo.dms','booker1@demo.dms','booker2@demo.dms','delivery@demo.dms','recovery@demo.dms','auditor@demo.dms','retailer@demo.dms','platform@demo.dms'];
  const r = await query<{email:string}>(`update users set password_hash=$1, status='active', deleted_at=null where lower(email)=any($2) returning email`, [hash, emails]);
  const missing = emails.filter(e=>!r.rows.some(x=>x.email.toLowerCase()===e.toLowerCase()));
  return NextResponse.json({ updated: r.rowCount, emails: r.rows.map(x=>x.email), missing });
}
