"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Invoice no', format: 'mono' },
  { key: 'supplierName', label: 'Supplier' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'paidAmount', label: 'Paid', align: 'end', format: 'money' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
];

export default function PayablesPage() {
  return (
    <ResourceList
      title="Payables"
      noun="open bill"
      endpoint="/api/lists/payables"
      columns={columns}
      searchPlaceholder="Search invoice no or supplier"
    />
  );
}
