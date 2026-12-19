import type { PoolClient } from 'pg';

/**
 * Reserve the next document number (invoice, order, receipt) for a branch.
 *
 * The document tables have NOT NULL number columns with no database default,
 * so the number has to be generated before the insert. `number_series` stores
 * the next value per tenant, branch and document type; the row is locked so two
 * requests cannot take the same number.
 */
export async function nextDocumentNumber(
  client: PoolClient,
  {
    tenantId,
    branchId,
    docType,
    prefix,
    table,
    column,
  }: {
    tenantId: string;
    branchId: string;
    docType: 'invoice' | 'order' | 'receipt' | 'purchase_order' | 'grn' | 'purchase_invoice';
    prefix: string;
    table: 'invoices' | 'sales_orders' | 'receipts' | 'purchase_orders' | 'grns' | 'purchase_invoices';
    column: 'invoice_no' | 'order_no' | 'receipt_no' | 'po_no' | 'grn_no';
  },
): Promise<string> {
  const series = await client.query<{ prefix: string; next_number: number; padding: number }>(
    `select prefix, next_number, padding
     from number_series
     where tenant_id = $1 and branch_id = $2 and doc_type = $3
     for update`,
    [tenantId, branchId, docType],
  );
  const row = series.rows[0];

  if (row) {
    await client.query(
      `update number_series
       set next_number = next_number + 1, updated_at = now()
       where tenant_id = $1 and branch_id = $2 and doc_type = $3`,
      [tenantId, branchId, docType],
    );
    return `${row.prefix}${String(row.next_number).padStart(row.padding ?? 5, '0')}`;
  }

  // No series row yet: continue after the highest number already in the table.
  const fallback = await client.query<{ next: number }>(
    `select coalesce(max(substring(${column} from '([0-9]+)$')::int), 0) + 1 as next
     from ${table}
     where tenant_id = $1`,
    [tenantId],
  );
  return `${prefix}${String(fallback.rows[0]?.next ?? 1).padStart(5, '0')}`;
}
