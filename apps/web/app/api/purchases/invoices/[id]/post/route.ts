import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';
import { notFound } from '@/lib/master-server';
import { statusConflict } from '@/lib/purchases-server';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return tenantApi(async (client, { tenantId, userId, permissions }) => {
    const denied = denyPermission(permissions, ['purchase:manage', 'accounting:manage']);
    if (denied) return denied;
    if (!z.string().uuid().safeParse(id).success) return notFound('Purchase invoice not found');
    const result = await client.query<{
      status: string; total: string; supplier_id: string | null; grn_id: string | null; invoice_no: string;
    }>(
      `select status, total::text, supplier_id, grn_id, invoice_no
       from purchase_invoices where id = $1 and tenant_id = $2 for update`,
      [id, tenantId],
    );
    const invoice = result.rows[0];
    if (!invoice) return notFound('Purchase invoice not found');
    if (invoice.status !== 'draft') return statusConflict('This purchase invoice is already posted');

    const total = Number(invoice.total ?? 0);
    await client.query(
      `update purchase_invoices
       set status = 'posted', balance = $1, posted_by = $2, posted_at = now(),
           updated_by = $2, updated_at = now()
       where id = $3 and tenant_id = $4`,
      [total, userId, id, tenantId],
    );
    if (invoice.supplier_id) {
      await client.query(
        'update suppliers set balance = balance + $1, updated_at = now() where id = $2 and tenant_id = $3',
        [total, invoice.supplier_id, tenantId],
      );
    }
    if (invoice.grn_id) {
      await client.query(
        'update grns set purchase_invoice_id = $1, updated_at = now() where id = $2 and tenant_id = $3',
        [id, invoice.grn_id, tenantId],
      );
    }
    return Response.json({ data: { id, invoiceNo: invoice.invoice_no, status: 'posted' } });
  });
}
