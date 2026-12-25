"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Bill #', format: 'mono' },
  { key: 'supplierName', label: 'Supplier' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'paidAmount', label: 'Paid', align: 'end', format: 'money' },
  { key: 'balance', label: 'Still to pay', align: 'end', format: 'money' },
];

export default function PayablesPage() {
  return (
    <ResourceList
      title="I owe suppliers"
      noun="unpaid bill"
      endpoint="/api/lists/payables"
      columns={columns}
      searchPlaceholder="Search by bill or supplier"
      rowHref={(row) => (row.id ? `/purchases/invoices/${row.id}` : null)}
    />
  );
}
