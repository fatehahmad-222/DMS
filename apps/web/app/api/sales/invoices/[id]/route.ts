import { z } from 'zod';
import { denyPermission, tenantApi } from '@/lib/api-helpers';

const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const optionalUuid = z.preprocess(emptyToNull, z.string().uuid().nullable().optional());
const optionalDate = z.preprocess(emptyToNull, z.coerce.date().nullable().optional());
const optionalText = z.preprocess(emptyToNull, z.string().nullable().optional());

const lineSchema = z.object({
  productId: z.string().uuid(),
  qty: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative(),
  discountPct: z.coerce.number().nonnegative().max(100).default(0),
  taxRate: z.coerce.number().nonnegative().default(0),
});

const invoicePatchSchema = z.object({
  retailerId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  salesmanStaffId: optionalUuid,
  invoiceDate: z.coerce.date().optional(),
  dueDate: optionalDate,
  lines: z.array(lineSchema).min(1).optional(),
  notes: optionalText,
});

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
              i.retailer_id, i.branch_id, i.warehouse_id, i.salesman_staff_id,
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
      `select il.id, il.product_id, il.qty::text, il.unit_price::text, il.discount_pct::text,
              il.tax_rate::text, il.discount_amount::text, il.tax_amount::text,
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
          retailerId: row.retailer_id,
          retailerCode: row.retailer_code ?? '—',
          retailerName: row.retailer_name ?? '—',
          retailerPhone: row.retailer_phone ?? '—',
          branchId: row.branch_id,
          branchName: row.branch_name ?? '—',
          warehouseId: row.warehouse_id,
          warehouseName: row.warehouse_name ?? '—',
          salesmanStaffId: row.salesman_staff_id,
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
          productId: line.product_id,
          productCode: line.product_code ?? '—',
          productName: line.product_name ?? '—',
          qty: Number(line.qty ?? 0),
          unitPrice: Number(line.unit_price ?? 0),
          discountPct: Number(line.discount_pct ?? 0),
          taxRate: Number(line.tax_rate ?? 0),
          discountAmount: Number(line.discount_amount ?? 0),
          taxAmount: Number(line.tax_amount ?? 0),
          lineTotal: Number(line.line_total ?? 0),
        })),
      },
    });
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Invoice not found' } }, { status: 404 });
  }

  try {
    return await tenantApi(async (client, { tenantId, userId, permissions }) => {
      const denied = denyPermission(permissions, 'sale:manage');
      if (denied) return denied;

      const current = await client.query(
        'select id, invoice_no, status, retailer_id, branch_id, warehouse_id, total::text from invoices where id = $1 and tenant_id = $2 limit 1',
        [id, tenantId],
      );
      const existing = current.rows[0];
      if (!existing) {
        return Response.json({ error: { code: 'NOT_FOUND', message: 'Invoice not found' } }, { status: 404 });
      }

      const body = invoicePatchSchema.parse(await request.json());
      const isDraft = existing.status === 'draft';
      const restrictedFields = ['retailerId', 'branchId', 'warehouseId', 'invoiceDate', 'lines'];
      if (!isDraft && restrictedFields.some((field) => body[field as keyof typeof body] !== undefined)) {
        return Response.json(
          { error: { code: 'CONFLICT', message: 'Completed invoices can only have notes and due date changed.' } },
          { status: 409 },
        );
      }

      const dueDate = body.dueDate === undefined ? undefined : body.dueDate;
      const notes = body.notes === undefined ? undefined : body.notes;
      const salesmanStaffId = isDraft && body.salesmanStaffId !== undefined ? body.salesmanStaffId : undefined;

      type ComputedLine = {
        productId: string;
        qty: number;
        unitPrice: number;
        discountPct: number;
        discountAmount: number;
        taxRate: number;
        taxAmount: number;
        lineTotal: number;
      };
      let computed: { subtotal: number; taxAmount: number; total: number; lines: ComputedLine[] } | null = null;

      if (isDraft && body.lines) {
        let subtotal = 0;
        let taxAmount = 0;
        const computedLines: ComputedLine[] = [];
        for (const line of body.lines) {
          const productResult = await client.query<{ id: string; trade_price: number }>(
            'select id, trade_price from products where id = $1 and tenant_id = $2 and deleted_at is null',
            [line.productId, tenantId],
          );
          if (!productResult.rows[0]) {
            return Response.json({ error: { code: 'NOT_FOUND', message: 'Product not found' } }, { status: 404 });
          }
          const unitPrice = line.unitPrice > 0 ? line.unitPrice : productResult.rows[0].trade_price;
          const discountAmount = Math.round((unitPrice * line.qty * line.discountPct) / 100 * 10000) / 10000;
          const taxable = unitPrice * line.qty - discountAmount;
          const lineTax = Math.round((taxable * line.taxRate) / 100 * 10000) / 10000;
          const lineTotal = taxable + lineTax;
          subtotal += lineTotal - lineTax;
          taxAmount += lineTax;
          computedLines.push({
            productId: line.productId,
            qty: line.qty,
            unitPrice,
            discountPct: line.discountPct,
            discountAmount,
            taxRate: line.taxRate,
            taxAmount: lineTax,
            lineTotal,
          });
        }
        computed = { subtotal, taxAmount, total: subtotal + taxAmount, lines: computedLines };
      }

      await client.query('BEGIN');
      try {
        const sets: string[] = ['updated_by = $3'];
        const values: unknown[] = [id, tenantId, userId];
        const add = (sql: string, value: unknown) => {
          values.push(value);
          sets.push(`${sql} = $${values.length}`);
        };

        if (body.retailerId !== undefined) {
          const check = await client.query('select id from retailers where id = $1 and tenant_id = $2 and deleted_at is null', [body.retailerId, tenantId]);
          if (!check.rows[0]) throw Object.assign(new Error('Retailer not found'), { status: 404 });
          add('retailer_id', body.retailerId);
        }
        if (body.branchId !== undefined) {
          const check = await client.query('select id from branches where id = $1 and tenant_id = $2 and deleted_at is null', [body.branchId, tenantId]);
          if (!check.rows[0]) throw Object.assign(new Error('Branch not found'), { status: 404 });
          add('branch_id', body.branchId);
        }
        if (body.warehouseId !== undefined) {
          const check = await client.query('select id from warehouses where id = $1 and tenant_id = $2 and deleted_at is null', [body.warehouseId, tenantId]);
          if (!check.rows[0]) throw Object.assign(new Error('Warehouse not found'), { status: 404 });
          add('warehouse_id', body.warehouseId);
        }
        if (body.invoiceDate !== undefined) add('invoice_date', body.invoiceDate);
        if (dueDate !== undefined) add('due_date', dueDate);
        if (notes !== undefined) add('notes', notes);
        if (salesmanStaffId !== undefined) add('salesman_staff_id', salesmanStaffId);
        if (computed) {
          add('subtotal', computed.subtotal);
          add('tax_amount', computed.taxAmount);
          add('total', computed.total);
          add('balance', computed.total);
        }

        await client.query(`update invoices set ${sets.join(', ')} where id = $1 and tenant_id = $2`, values);

        if (computed) {
          await client.query('delete from invoice_lines where invoice_id = $1 and tenant_id = $2', [id, tenantId]);
          for (const line of computed.lines) {
            await client.query(
              `insert into invoice_lines (tenant_id, invoice_id, product_id, uom, qty, qty_base, unit_price,
                   discount_pct, discount_amount, scheme_discount, tax_rate, tax_amount, line_total, cost_price, cost_total)
               values ($1,$2,$3,'PCS',$4,$4,$5,$6,$7,0,$8,$9,$10,0,0)`,
              [tenantId, id, line.productId, line.qty, line.unitPrice, line.discountPct, line.discountAmount, line.taxRate, line.taxAmount, line.lineTotal],
            );
          }
        }

        await client.query('COMMIT');
      } catch (e: any) {
        await client.query('ROLLBACK');
        return Response.json(
          { error: { code: 'VALIDATION_ERROR', message: e?.message ?? 'Could not update invoice' } },
          { status: e?.status ?? 400 },
        );
      }

      return Response.json({ data: { id, invoiceNo: existing.invoice_no, total: computed ? computed.total : Number(existing.total) } });
    });
  } catch (e: any) {
    if (e instanceof z.ZodError) {
      return Response.json({ error: { code: 'VALIDATION_ERROR', message: e.errors[0]?.message ?? 'Validation failed' } }, { status: 400 });
    }
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: e.message ?? 'Internal server error' } }, { status: 500 });
  }
}
