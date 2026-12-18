"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Invoice no', format: 'mono' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'retailerName', label: 'Retailer' },
  { key: 'dueDate', label: 'Due date', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
];

export default function SalesInvoicesPage() {
  return (
    <ResourceList
      title="Invoices"
      noun="invoice"
      endpoint="/api/sales/invoices"
      columns={columns}
      searchPlaceholder="Search invoice no or retailer"
      addHref="/sales/invoices/new"
      addLabel="New invoice"
      rowHref={(row) => `/sales/invoices/${row.id}`}
    />
  );
}
