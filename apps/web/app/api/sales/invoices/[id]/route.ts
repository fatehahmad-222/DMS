import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Invoice not found' } }, { status: 404 });
  }

  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, 'sale:view');
    if (denied) return denied;
    const invoiceResult = await client.query(
      `select i.id, i.invoice_no, i.invoice_date, i.due_date, i.status, i.delivery_status,
              i.subtotal::text, i.discount_amount::text, i.scheme_discount::text, i.tax_amount::text,
              i.total::text, i.paid_amount::text, i.balance::text, i.notes,
              r.code as retailer_code, r.name as retailer_name, r.phone as retailer_phone,
              b.name as branch_name, w.name as warehouse_name
       from invoices i
       left join retailers r on r.id = i.retailer_id
       left join branches b on b.id = i.branch_id
       left join warehouses w on w.id = i.warehouse_id
       where i.id = $1 and i.tenant_id = $2
       limit 1`,
      [id, tenantId],
    );
    if (!invoiceResult.rows[0]) {
      return Response.json({ error: { code: 'NOT_FOUND', message: 'Invoice not found' } }, { status: 404 });
    }
    const linesResult = await client.query(
      `select il.id, il.qty::text, il.unit_price::text, il.discount_amount::text, il.tax_amount::text,
              il.line_total::text, p.code as product_code, p.name as product_name
       from invoice_lines il
       left join products p on p.id = il.product_id
       where il.invoice_id = $1 and il.tenant_id = $2
       order by il.created_at asc, il.id asc`,
      [id, tenantId],
    );

    const row = invoiceResult.rows[0];
    return Response.json({
      data: {
        invoice: {
          id: row.id,
          invoiceNo: row.invoice_no,
          invoiceDate: row.invoice_date,
          dueDate: row.due_date,
          status: row.status,
          deliveryStatus: row.delivery_status ?? '—',
          retailerCode: row.retailer_code ?? '—',
          retailerName: row.retailer_name ?? '—',
          retailerPhone: row.retailer_phone ?? '—',
          branchName: row.branch_name ?? '—',
          warehouseName: row.warehouse_name ?? '—',
          subtotal: Number(row.subtotal ?? 0),
          discountAmount: Number(row.discount_amount ?? 0),
          schemeDiscount: Number(row.scheme_discount ?? 0),
          taxAmount: Number(row.tax_amount ?? 0),
          total: Number(row.total ?? 0),
          paidAmount: Number(row.paid_amount ?? 0),
          balance: Number(row.balance ?? 0),
          notes: row.notes ?? '',
        },
        lines: linesResult.rows.map((line: any) => ({
          id: line.id,
          productCode: line.product_code ?? '—',
          productName: line.product_name ?? '—',
          qty: Number(line.qty ?? 0),
          unitPrice: Number(line.unit_price ?? 0),
          discountAmount: Number(line.discount_amount ?? 0),
          taxAmount: Number(line.tax_amount ?? 0),
          lineTotal: Number(line.line_total ?? 0),
        })),
      },
    });
  });
}
