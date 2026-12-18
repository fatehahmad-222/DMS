import { tenantApi } from '@/lib/api-helpers';

export async function GET() {
  return tenantApi(async (client, { tenantId }) => {
    const [branches, companies, staff] = await Promise.all([
      client.query(
        'select id, code, name from branches where tenant_id = $1 and deleted_at is null order by name asc',
        [tenantId],
      ),
      client.query(
        'select id, code, name from companies where tenant_id = $1 and deleted_at is null order by name asc',
        [tenantId],
      ),
      client.query(
        'select id, code, full_name from staff where tenant_id = $1 and deleted_at is null order by full_name asc',
        [tenantId],
      ),
    ]);

    return Response.json({
      data: {
        branches: branches.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
        companies: companies.rows.map((row: any) => ({ id: row.id, code: row.code, name: row.name })),
        staff: staff.rows.map((row: any) => ({
          id: row.id,
          code: row.code,
          name: row.full_name,
        })),
      },
    });
  });
}
