import { query } from '@/lib/db';

export async function GET() {
  try {
    await query('select 1');
    return Response.json({
      data: { status: 'ok', service: 'dms-api', database: { status: 'ok' } },
    });
  } catch {
    return Response.json(
      { data: { status: 'degraded', service: 'dms-api', database: { status: 'down' } } },
      { status: 503 },
    );
  }
}
