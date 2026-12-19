import type { PoolClient } from 'pg';
import { z } from 'zod';
import { dateOnly, notFound, optionalDate, optionalText, optionalUuid, requiredDate } from '@/lib/master-server';

const money = z.coerce.number().nonnegative();

export const poLineSchema = z.object({
  productId: z.string().uuid('Select a product on every line'),
  qty: z.coerce.number().positive('Quantity must be more than zero'),
  unitCost: money,
  taxRate: money.max(100, 'Tax rate cannot be more than 100'),
});

export const poSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  branchId: z.string().uuid('Select a branch'),
  companyId: optionalUuid,
  warehouseId: optionalUuid,
  orderDate: requiredDate,
  expectedDate: optionalDate,
  freightAmount: money.default(0),
  notes: optionalText,
  lines: z.array(poLineSchema).min(1, 'Add at least one line'),
});

export const grnLineSchema = z.object({
  productId: z.string().uuid('Select a product on every line'),
  batchNo: optionalText,
  mfgDate: optionalDate,
  expiryDate: optionalDate,
  qty: z.coerce.number().positive('Quantity must be more than zero'),
  qtyDamaged: money.default(0),
  unitCost: money,
  taxRate: money.max(100, 'Tax rate cannot be more than 100'),
  notes: optionalText,
});

export const grnSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  branchId: z.string().uuid('Select a branch'),
  warehouseId: z.string().uuid('Select a warehouse'),
  companyId: optionalUuid,
  purchaseOrderId: optionalUuid,
  receiptDate: requiredDate,
  supplierInvoiceNo: optionalText,
  supplierInvoiceDate: optionalDate,
  freightAmount: money.default(0),
  notes: optionalText,
  lines: z.array(grnLineSchema).min(1, 'Add at least one line'),
});

export const piLineSchema = z.object({
  productId: z.string().uuid('Select a product on every line'),
  qty: z.coerce.number().positive('Quantity must be more than zero'),
  unitCost: money,
  taxRate: money.max(100, 'Tax rate cannot be more than 100'),
});

export const piSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  branchId: z.string().uuid('Select a branch'),
  companyId: optionalUuid,
  grnId: optionalUuid,
  invoiceDate: requiredDate,
  dueDate: optionalDate,
  supplierInvoiceNo: optionalText,
  freightAmount: money.default(0),
  notes: optionalText,
  lines: z.array(piLineSchema).min(1, 'Add at least one line'),
});

export type PoInput = z.infer<typeof poSchema>;
export type GrnInput = z.infer<typeof grnSchema>;
export type PiInput = z.infer<typeof piSchema>;

const round4 = (value: number) => Math.round(value * 10000) / 10000;

export function computeSimpleLines<T extends { qty: number; unitCost: number; taxRate: number }>(lines: T[]) {
  let subtotal = 0;
  let taxAmount = 0;
  const computed = lines.map((line) => {
    const base = round4(line.qty * line.unitCost);
    const tax = round4((base * line.taxRate) / 100);
    const lineTotal = round4(base + tax);
    subtotal += base;
    taxAmount += tax;
    return { ...line, base, taxAmount: tax, lineTotal };
  });
  return { lines: computed, subtotal: round4(subtotal), taxAmount: round4(taxAmount) };
}

export function computeGrnLines(lines: z.infer<typeof grnLineSchema>[]) {
  let subtotal = 0;
  let taxAmount = 0;
  const computed = lines.map((line) => {
    const accepted = round4(line.qty - (line.qtyDamaged ?? 0));
    const base = round4(accepted * line.unitCost);
    const tax = round4((base * line.taxRate) / 100);
    const lineTotal = round4(base + tax);
    subtotal += base;
    taxAmount += tax;
    return { ...line, accepted, base, taxAmount: tax, lineTotal };
  });
  return { lines: computed, subtotal: round4(subtotal), taxAmount: round4(taxAmount) };
}

export async function requireRef(
  client: PoolClient,
  table: 'suppliers' | 'branches' | 'warehouses' | 'companies' | 'products' | 'grns',
  id: string,
  tenantId: string,
  label: string,
): Promise<Response | null> {
  const activeCondition = table === 'grns' ? '' : ' and deleted_at is null';
  const result = await client.query<{ id: string }>(
    `select id from ${table} where id = $1 and tenant_id = $2${activeCondition} limit 1`,
    [id, tenantId],
  );
  return result.rows[0] ? null : notFound(`${label} not found`);
}

export async function requireRefs(
  client: PoolClient,
  tenantId: string,
  body: {
    supplierId?: string | null;
    branchId?: string | null;
    warehouseId?: string | null;
    companyId?: string | null;
    grnId?: string | null;
  },
): Promise<Response | null> {
  if (body.supplierId) {
    const missing = await requireRef(client, 'suppliers', body.supplierId, tenantId, 'Supplier');
    if (missing) return missing;
  }
  if (body.branchId) {
    const missing = await requireRef(client, 'branches', body.branchId, tenantId, 'Branch');
    if (missing) return missing;
  }
  if (body.warehouseId) {
    const missing = await requireRef(client, 'warehouses', body.warehouseId, tenantId, 'Warehouse');
    if (missing) return missing;
  }
  if (body.companyId) {
    const missing = await requireRef(client, 'companies', body.companyId, tenantId, 'Company');
    if (missing) return missing;
  }
  if (body.grnId) {
    const missing = await requireRef(client, 'grns', body.grnId, tenantId, 'Goods receipt');
    if (missing) return missing;
  }
  return null;
}

export async function requireProducts(client: PoolClient, productIds: string[], tenantId: string) {
  const unique = Array.from(new Set(productIds));
  for (const id of unique) {
    const missing = await requireRef(client, 'products', id, tenantId, 'Product');
    if (missing) return missing;
  }
  return null;
}

export function statusConflict(message: string): Response {
  return Response.json({ error: { code: 'CONFLICT', message } }, { status: 409 });
}

export function mapDocumentLine(row: any) {
  return {
    id: row.id,
    productId: row.product_id,
    productCode: row.product_code ?? '',
    productName: row.product_name ?? '',
    uom: row.uom ?? 'PCS',
    qty: Number(row.qty ?? row.qty_received ?? 0),
    qtyReceived: Number(row.qty_received ?? 0),
    qtyAccepted: Number(row.qty_accepted ?? 0),
    qtyDamaged: Number(row.qty_damaged ?? 0),
    receivedQty: Number(row.received_qty ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
    taxRate: Number(row.tax_rate ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    lineTotal: Number(row.line_total ?? 0),
    batchNo: row.batch_no ?? '',
    mfgDate: dateOnly(row.mfg_date),
    expiryDate: dateOnly(row.expiry_date),
    notes: row.notes ?? '',
  };
}
