"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Invoice #', format: 'mono' },
  { key: 'retailerName', label: 'Customer' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'paidAmount', label: 'Received', align: 'end', format: 'money' },
  { key: 'balance', label: 'Still owed', align: 'end', format: 'money' },
];

export default function ReceivablesPage() {
  return (
    <ResourceList
      title="Customers owe me"
      noun="unpaid invoice"
      endpoint="/api/lists/receivables"
      columns={columns}
      searchPlaceholder="Search by invoice or customer"
      rowHref={(row) => `/sales/invoices/${row.id}`}
    />
  );
}
