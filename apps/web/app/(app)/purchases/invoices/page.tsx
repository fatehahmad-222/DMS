"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Bill #', format: 'mono' },
  { key: 'supplierInvoiceNo', label: 'Supplier no' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'supplierName', label: 'Supplier' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'balance', label: 'Still to pay', align: 'end', format: 'money' },
];

export default function PurchaseInvoicesPage() {
  return (
    <ResourceList
      title="Buy stock (supplier bills)"
      noun="supplier bill"
      endpoint="/api/lists/purchase-invoices"
      columns={columns}
      searchPlaceholder="Search by bill or supplier"
      addHref="/purchases/invoices/new"
      addLabel="Add supplier bill"
      rowHref={(row) => (row.id ? `/purchases/invoices/${row.id}` : null)}
    />
  );
}
