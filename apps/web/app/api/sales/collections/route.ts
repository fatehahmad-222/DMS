import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission } from '@/lib/api-helpers';
import { z } from 'zod';
import { nextDocumentNumber } from '@/lib/doc-number';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
const optionalText = z.preprocess(emptyToNull, z.string().nullable().optional());

const collectionBodySchema = z.object({
  retailerId: z.string().uuid(),
  branchId: z.string().uuid(),
  routeId: optionalUuid,
  salesmanStaffId: optionalUuid,
  receiptDate: z.coerce.date(),
  amount: z.coerce.number().positive(),
  paymentMethod: z.enum(['cash', 'cheque', 'bank', 'wallet']).default('cash'),
  referenceNo: optionalText,
  notes: optionalText,
});

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const denied = denyPermission(user.permissions, 'collection:manage');
    if (denied) return denied;
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    return await withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
      const body = collectionBodySchema.parse(await request.json());

      const retailerResult = await client.query<{ id: string }>(
        'select id from retailers where id = $1 and tenant_id = $2 and deleted_at is null',
        [body.retailerId, tenantId],
      );
      if (!retailerResult.rows[0]) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Retailer not found' } }, { status: 404 });
      }

      const branchResult = await client.query<{ id: string }>(
        'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
        [body.branchId, tenantId],
      );
      const branch = branchResult.rows[0];
      if (!branch) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Branch not found' } }, { status: 404 });
      }

      const receiptNo = await nextDocumentNumber(client, {
        tenantId,
        branchId: branch.id,
        docType: 'receipt',
        prefix: 'RCP-',
        table: 'receipts',
        column: 'receipt_no',
      });

      const receiptResult = await client.query<{ id: string }>(
        `insert into receipts (tenant_id, branch_id, retailer_id, route_id, salesman_staff_id,
             receipt_date, payment_method, amount, allocated_amount, unallocated_amount, status, source,
             reference_no, notes, receipt_no, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,0,$8,'posted','office',$9,$10,$11,$12)
         returning id`,
        [tenantId, branch.id, body.retailerId, body.routeId ?? null, body.salesmanStaffId ?? null,
         body.receiptDate, body.paymentMethod, body.amount, body.referenceNo ?? null, body.notes ?? null,
         receiptNo, user.id],
      );
      const receipt = receiptResult.rows[0];

      return Response.json({ data: { id: receipt.id, receiptNo, amount: body.amount } });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: e.message ?? 'Internal server error' } }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { denyPermission, parseListQuery, paginated, searchParamsToObject, tenantApi } = await import('@/lib/api-helpers');
  const q = parseListQuery(searchParamsToObject(request));
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'collection:view');
    if (denied) return denied;
    const values: unknown[] = [tenantId];
    const conditions = ['rc.tenant_id = $1'];
    if (q.search) {
      values.push(`%${q.search}%`);
      conditions.push(`(rc.receipt_no ilike $${values.length} or r.name ilike $${values.length} or r.code ilike $${values.length})`);
    }
    const where = conditions.join(' and ');
    const count = await client.query(
      `select count(*)::int as total from receipts rc left join retailers r on r.id = rc.retailer_id where ${where}`,
      values,
    );
    const rows = await client.query(
      `select rc.id, rc.receipt_no, rc.receipt_date, rc.payment_method, rc.amount::text,
              rc.allocated_amount::text, rc.unallocated_amount::text, rc.reference_no, rc.status,
              r.name as retailer_name
       from receipts rc left join retailers r on r.id = rc.retailer_id
       where ${where}
       order by rc.receipt_date desc, rc.created_at desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, q.pageSize, q.offset],
    );
    return paginated(
      rows.rows.map((row: any) => ({
        id: row.id,
        receiptNo: row.receipt_no,
        receiptDate: row.receipt_date,
        retailerName: row.retailer_name ?? '—',
        paymentMethod: row.payment_method ?? '—',
        referenceNo: row.reference_no ?? '—',
        amount: Number(row.amount ?? 0),
        allocatedAmount: Number(row.allocated_amount ?? 0),
        unallocatedAmount: Number(row.unallocated_amount ?? 0),
        status: row.status,
      })),
      count.rows[0]?.total ?? 0,
      q,
    );
  });
}
