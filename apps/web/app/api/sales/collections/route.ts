import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { z } from 'zod';

const collectionBodySchema = z.object({
  retailerId: z.string().uuid(),
  branchId: z.string().uuid(),
  routeId: z.string().uuid().optional().nullable(),
  salesmanStaffId: z.string().uuid().optional().nullable(),
  receiptDate: z.coerce.date(),
  amount: z.coerce.number().positive(),
  paymentMethod: z.enum(['cash', 'cheque', 'bank', 'wallet']).default('cash'),
  referenceNo: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    const tenantId = user.tenantId;
    if (!tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }

    return withTenantClient({ tenantId, platformAdmin: user.isPlatformAdmin }, async (client) => {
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

      const receiptResult = await client.query<{ id: string; receipt_no: string | null }>(
        `insert into receipts (tenant_id, branch_id, retailer_id, route_id, salesman_staff_id,
             receipt_date, payment_method, amount, allocated_amount, unallocated_amount, status, source,
             notes, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,0,$8,'posted','office',$9,$10,$10)
         returning id, receipt_no`,
        [tenantId, branch.id, body.retailerId, body.routeId ?? null, body.salesmanStaffId ?? null,
         body.receiptDate, body.paymentMethod, body.amount, body.notes ?? null, user.id],
      );
      const receipt = receiptResult.rows[0];
      const receiptNo = receipt.receipt_no ?? `RCV-${String(new Date(body.receiptDate).getFullYear()).slice(2)}-${String(receipt.id).slice(0, 8)}`;
      await client.query('update receipts set receipt_no = $1 where id = $2', [receiptNo, receipt.id]);

      return Response.json({ data: { id: receipt.id, receiptNo, amount: body.amount } });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: e.message ?? 'Internal server error' } }, { status: 500 });
  }
}
