"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Warehouse' },
  { key: 'type', label: 'Type' },
  { key: 'branchName', label: 'Branch' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function WarehousesPage() {
  return (
    <ResourceList
      title="Warehouses"
      noun="warehouse"
      endpoint="/api/lists/warehouses"
      columns={columns}
      searchPlaceholder="Search code, name or branch"
      addHref="/inventory/warehouses/new"
      addLabel="Add warehouse"
      rowHref={(row) => `/inventory/warehouses/${row.id}`}
    />
  );
}
