import type { FastifyInstance } from 'fastify';
import type { QueryResultRow } from 'pg';
import { z } from 'zod';
import { errors } from '@dms/shared';
import { query, runWithDbContext } from '../db.js';

const lineSchema = z.object({
  productId: z.string().uuid(),
  qty: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative(),
  discountPct: z.coerce.number().nonnegative().max(100).default(0),
  taxRate: z.coerce.number().nonnegative().default(0),
});

const invoiceBodySchema = z.object({
  retailerId: z.string().uuid(),
  branchId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  routeId: z.string().uuid().optional().nullable(),
  salesmanStaffId: z.string().uuid().optional().nullable(),
  priceListId: z.string().uuid().optional().nullable(),
  invoiceDate: z.coerce.date(),
  dueDate: z.coerce.date().optional().nullable(),
  lines: z.array(lineSchema).min(1),
  notes: z.string().optional().nullable(),
});

interface RetailerRow extends QueryResultRow {
  id: string;
  balance: number;
  creditLimit: number;
  creditDays: number;
}

interface ProductRow extends QueryResultRow {
  id: string;
  tradePrice: number;
  taxGroupId: string | null;
}

export function registerSalesRoutes(app: FastifyInstance): void {
  app.post(
    '/api/v1/sales/invoices',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');

      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const body = invoiceBodySchema.parse(request.body);
          const retailerResult = await query<RetailerRow>(
            'select id, balance, credit_limit, credit_days from retailers where id = $1 and tenant_id = $2 and deleted_at is null',
            [body.retailerId, tenantId],
          );
          const retailer = retailerResult.rows[0];
          if (!retailer) throw errors.notFound('Retailer');

          let subtotal = 0;
          let taxAmount = 0;
          const lines: Array<{
            productId: string;
            qty: number;
            unitPrice: number;
            discountPct: number;
            taxRate: number;
            discountAmount: number;
            taxAmount: number;
            lineTotal: number;
          }> = [];
          for (const line of body.lines) {
            const productResult = await query<ProductRow>(
              'select id, trade_price, tax_group_id from products where id = $1 and tenant_id = $2 and deleted_at is null',
              [line.productId, tenantId],
            );
            const product = productResult.rows[0];
            if (!product) throw errors.notFound('Product');
            const unitPrice = line.unitPrice > 0 ? line.unitPrice : product.tradePrice;
            const taxRate = line.taxRate > 0 ? line.taxRate : 0;
            const discountAmount = Math.round((unitPrice * line.qty * line.discountPct) / 100 * 10000) / 10000;
            const taxable = unitPrice * line.qty - discountAmount;
            const lineTax = Math.round((taxable * taxRate) / 100 * 10000) / 10000;
            const lineTotal = taxable + lineTax;
            subtotal += lineTotal - lineTax;
            taxAmount += lineTax;
            lines.push({
              productId: line.productId,
              qty: line.qty,
              unitPrice,
              discountPct: line.discountPct,
              taxRate,
              discountAmount,
              taxAmount: lineTax,
              lineTotal,
            });
          }
          const total = subtotal + taxAmount;

          const branchResult = await query<{ id: string }>(
            'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
            [body.branchId, tenantId],
          );
          const branch = branchResult.rows[0];
          if (!branch) throw errors.notFound('Branch');

          const warehouseResult = await query<{ id: string }>(
            'select id from warehouses where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
            [body.warehouseId, tenantId],
          );
          const warehouse = warehouseResult.rows[0];
          if (!warehouse) throw errors.notFound('Warehouse');

          const invoiceResult = await query<{ id: string; invoiceNo: string }>(
            `insert into invoices (tenant_id, branch_id, warehouse_id, retailer_id, route_id, salesman_staff_id,
                 price_list_id, invoice_date, due_date, status, delivery_status, source, subtotal, discount_amount,
                 scheme_discount, tax_amount, freight_amount, total, paid_amount, credit_note_amount, balance,
                 notes, created_by, updated_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft','pending','office',$10,$11,$12,$13,0,$14,0,0,$14,$15,$16)
             returning id, invoice_no`,
            [
              tenantId,
              branch.id,
              warehouse.id,
              body.retailerId,
              body.routeId ?? null,
              body.salesmanStaffId ?? null,
              body.priceListId ?? null,
              body.invoiceDate,
              body.dueDate ?? null,
              subtotal,
              0,
              0,
              taxAmount,
              total,
              body.notes ?? null,
              auth.id,
              auth.id,
            ],
          );
          const invoice = invoiceResult.rows[0];

          const invoiceNo =
            invoice.invoiceNo ||
            `INV-${String(new Date(body.invoiceDate).getFullYear()).slice(2)}-${String(invoice.id).slice(0, 8)}`;
          await query(
            'update invoices set invoice_no = $1 where id = $2',
            [invoiceNo, invoice.id],
          );

          for (const line of lines) {
            await query(
              `insert into invoice_lines (tenant_id, invoice_id, product_id, uom, qty, qty_base, unit_price,
                   discount_pct, discount_amount, scheme_discount, tax_rate, tax_amount, line_total, cost_price, cost_total)
               values ($1,$2,$3,'PCS',$4,$4,$5,$6,$7,0,$8,$9,$10,0,0)`,
              [
                tenantId,
                invoice.id,
                line.productId,
                line.qty,
                line.unitPrice,
                line.discountPct,
                line.discountAmount,
                line.taxRate,
                line.taxAmount,
                line.lineTotal,
              ],
            );
          }

          return { data: { id: invoice.id, invoiceNo, total } };
        },
      );
    },
  );

  app.post(
    '/api/v1/sales/orders',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');

      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const body = z
            .object({
              retailerId: z.string().uuid(),
              branchId: z.string().uuid(),
              warehouseId: z.string().uuid().optional().nullable(),
              routeId: z.string().uuid().optional().nullable(),
              salesmanStaffId: z.string().uuid().optional().nullable(),
              orderDate: z.coerce.date(),
              lines: z.array(lineSchema).min(1),
              notes: z.string().optional().nullable(),
            })
            .parse(request.body);

          const retailerResult = await query<RetailerRow>(
            'select id from retailers where id = $1 and tenant_id = $2 and deleted_at is null',
            [body.retailerId, tenantId],
          );
          if (!retailerResult.rows[0]) throw errors.notFound('Retailer');

          let subtotal = 0;
          for (const line of body.lines) {
            const productResult = await query<ProductRow>(
              'select id, trade_price from products where id = $1 and tenant_id = $2 and deleted_at is null',
              [line.productId, tenantId],
            );
            const product = productResult.rows[0];
            if (!product) throw errors.notFound('Product');
            subtotal += (line.unitPrice > 0 ? line.unitPrice : product.tradePrice) * line.qty;
          }

          const branchResult = await query<{ id: string }>(
            'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
            [body.branchId, tenantId],
          );
          const branch = branchResult.rows[0];
          if (!branch) throw errors.notFound('Branch');

          const orderResult = await query<{ id: string; orderNo: string }>(
            `insert into sales_orders (tenant_id, branch_id, warehouse_id, retailer_id, route_id, salesman_staff_id,
                 order_date, status, subtotal, total, credit_status, created_by, updated_by)
             values ($1,$2,$3,$4,$5,$6,'draft','draft',$7,$7,'ok',$8,$8)
             returning id, order_no`,
            [
              tenantId,
              branch.id,
              body.warehouseId ?? null,
              body.retailerId,
              body.routeId ?? null,
              body.salesmanStaffId ?? null,
              subtotal,
              auth.id,
            ],
          );
          const order = orderResult.rows[0];

          const orderNo =
            order.orderNo ||
            `ORD-${String(new Date(body.orderDate).getFullYear()).slice(2)}-${String(order.id).slice(0, 8)}`;
          await query('update sales_orders set order_no = $1 where id = $2', [orderNo, order.id]);

          for (const line of body.lines) {
            const productResult = await query<ProductRow>(
              'select id, trade_price from products where id = $1 and tenant_id = $2 and deleted_at is null',
              [line.productId, tenantId],
            );
            const product = productResult.rows[0];
            const unitPrice = line.unitPrice > 0 ? line.unitPrice : product.tradePrice;
            const lineTotal = unitPrice * line.qty;
            await query(
              `insert into sales_order_lines (tenant_id, sales_order_id, product_id, uom, qty, qty_base, unit_price,
                   discount_pct, discount_amount, scheme_discount, tax_rate, tax_amount, line_total)
               values ($1,$2,$3,'PCS',$4,$4,$5,0,0,0,0,0,$6)`,
              [tenantId, order.id, line.productId, line.qty, unitPrice, lineTotal],
            );
          }

          return { data: { id: order.id, orderNo, total: subtotal } };
        },
      );
    },
  );

  app.post(
    '/api/v1/sales/collections',
    { preHandler: app.requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw errors.unauthenticated();
      const tenantId = auth.tenantId;
      if (!tenantId) throw errors.forbidden('An organization context is required');

      return await runWithDbContext(
        { tenantId, platformAdmin: auth.isPlatformAdmin },
        async () => {
          const body = z
            .object({
              retailerId: z.string().uuid(),
              branchId: z.string().uuid(),
              routeId: z.string().uuid().optional().nullable(),
              salesmanStaffId: z.string().uuid().optional().nullable(),
              receiptDate: z.coerce.date(),
              amount: z.coerce.number().positive(),
              paymentMethod: z.enum(['cash', 'cheque', 'bank', 'wallet']).default('cash'),
              referenceNo: z.string().optional().nullable(),
              notes: z.string().optional().nullable(),
            })
            .parse(request.body);

          const retailerResult = await query<{ id: string }>(
            'select id from retailers where id = $1 and tenant_id = $2 and deleted_at is null',
            [body.retailerId, tenantId],
          );
          if (!retailerResult.rows[0]) throw errors.notFound('Retailer');

          const branchResult = await query<{ id: string }>(
            'select id from branches where id = $1 and tenant_id = $2 and deleted_at is null limit 1',
            [body.branchId, tenantId],
          );
          const branch = branchResult.rows[0];
          if (!branch) throw errors.notFound('Branch');

          const receiptResult = await query<{ id: string; receiptNo: string }>(
            `insert into receipts (tenant_id, branch_id, retailer_id, route_id, salesman_staff_id,
                 receipt_date, payment_method, amount, allocated_amount, unallocated_amount, status, source,
                 notes, created_by, updated_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,0,$8,'posted','office',$9,$10,$10)
             returning id, receipt_no`,
            [
              tenantId,
              branch.id,
              body.retailerId,
              body.routeId ?? null,
              body.salesmanStaffId ?? null,
              body.receiptDate,
              body.paymentMethod,
              body.amount,
              body.notes ?? null,
              auth.id,
            ],
          );
          const receipt = receiptResult.rows[0];
          const receiptNo =
            receipt.receiptNo ||
            `RCV-${String(new Date(body.receiptDate).getFullYear()).slice(2)}-${String(receipt.id).slice(0, 8)}`;
          await query('update receipts set receipt_no = $1 where id = $2', [receiptNo, receipt.id]);

          return { data: { id: receipt.id, receiptNo, amount: body.amount } };
        },
      );
    },
  );
}

