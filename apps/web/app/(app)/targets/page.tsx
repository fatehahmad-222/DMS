"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'name', label: 'Target' },
  { key: 'periodStart', label: 'From', format: 'date' },
  { key: 'periodEnd', label: 'To', format: 'date' },
  { key: 'scopeType', label: 'Scope' },
  { key: 'targetType', label: 'Type' },
  { key: 'targetValue', label: 'Target', align: 'end', format: 'number' },
  { key: 'achievedValue', label: 'Achieved', align: 'end', format: 'number' },
  { key: 'achievementPct', label: 'Achieved %', align: 'end', format: 'percent' },
];

export default function TargetsPage() {
  return (
    <ResourceList
      title="Targets"
      noun="target"
      endpoint="/api/masters/targets"
      columns={columns}
      searchPlaceholder="Search name, scope or type"
      addHref="/targets/new"
      addLabel="Add target"
      rowHref={(row) => `/targets/${row.id}`}
    />
  );
}
