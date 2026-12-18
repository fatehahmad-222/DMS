"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Invoice no', format: 'mono' },
  { key: 'retailerName', label: 'Retailer' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'paidAmount', label: 'Paid', align: 'end', format: 'money' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
];

export default function ReceivablesPage() {
  return (
    <ResourceList
      title="Receivables"
      noun="open invoice"
      endpoint="/api/lists/receivables"
      columns={columns}
      searchPlaceholder="Search invoice no, retailer or code"
      rowHref={(row) => `/sales/invoices/${row.id}`}
    />
  );
}
