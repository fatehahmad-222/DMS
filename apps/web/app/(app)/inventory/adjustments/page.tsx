"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'adjustmentNo', label: 'Adjustment no', format: 'mono' },
  { key: 'adjustmentDate', label: 'Date', format: 'date' },
  { key: 'adjustmentType', label: 'Type' },
  { key: 'warehouseName', label: 'Warehouse' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'totalValue', label: 'Value', align: 'end', format: 'money' },
];

export default function AdjustmentsPage() {
  return (
    <ResourceList
      title="Adjustments"
      noun="adjustment"
      endpoint="/api/inventory/adjustments"
      columns={columns}
      searchPlaceholder="Search adjustment no, type or warehouse"
      addHref="/inventory/adjustments/new"
      addLabel="New adjustment"
      rowHref={(row) => `/inventory/adjustments/${row.id}`}
    />
  );
}
