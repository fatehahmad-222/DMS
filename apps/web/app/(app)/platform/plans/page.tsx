"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Plan' },
  { key: 'priceMonthly', label: 'Monthly price', align: 'end', format: 'money' },
  { key: 'currency', label: 'Currency' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function PlatformPlansPage() {
  return (
    <ResourceList
      title="Plans"
      noun="plan"
      endpoint="/api/lists/plans"
      columns={columns}
      searchPlaceholder="Search plan code or name"
    />
  );
}
