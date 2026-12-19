"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Supplier' },
  { key: 'contactPerson', label: 'Contact' },
  { key: 'phone', label: 'Phone' },
  { key: 'paymentTermsDays', label: 'Credit days', align: 'end', format: 'number' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function SuppliersPage() {
  return (
    <ResourceList
      title="Suppliers"
      noun="supplier"
      endpoint="/api/lists/suppliers"
      columns={columns}
      searchPlaceholder="Search code or supplier name"
      addHref="/masters/suppliers/new"
      addLabel="Add supplier"
      rowHref={(row) => (row.id ? `/masters/suppliers/${row.id}` : null)}
    />
  );
}
