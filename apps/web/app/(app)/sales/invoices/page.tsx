"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'invoiceNo', label: 'Invoice #', format: 'mono' },
  { key: 'invoiceDate', label: 'Date', format: 'date' },
  { key: 'retailerName', label: 'Customer' },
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
      searchPlaceholder="Search by invoice # or customer"
      addHref="/sales/invoices/new"
      addLabel="New invoice"
      rowHref={(row) => `/sales/invoices/${row.id}`}
    />
  );
}
