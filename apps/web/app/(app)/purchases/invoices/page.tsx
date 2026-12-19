"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Invoice no', format: 'mono' },
  { key: 'supplierInvoiceNo', label: 'Supplier no' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'supplierName', label: 'Supplier' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
];

export default function PurchaseInvoicesPage() {
  return (
    <ResourceList
      title="Purchase invoices"
      noun="purchase invoice"
      endpoint="/api/lists/purchase-invoices"
      columns={columns}
      searchPlaceholder="Search invoice no or supplier"
      addHref="/purchases/invoices/new"
      addLabel="Add purchase invoice"
      rowHref={(row) => (row.id ? `/purchases/invoices/${row.id}` : null)}
    />
  );
}
