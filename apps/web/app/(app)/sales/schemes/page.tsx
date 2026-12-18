"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Scheme' },
  { key: 'companyName', label: 'Company' },
  { key: 'schemeType', label: 'Type' },
  { key: 'startDate', label: 'From', format: 'date' },
  { key: 'endDate', label: 'To', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'usedAmount', label: 'Used', align: 'end', format: 'money' },
];

export default function SchemesPage() {
  return (
    <ResourceList
      title="Schemes"
      noun="scheme"
      endpoint="/api/lists/schemes"
      columns={columns}
      searchPlaceholder="Search scheme or company"
      addHref="/sales/schemes/new"
      addLabel="Add scheme"
      rowHref={(row) => `/sales/schemes/${row.id}`}
    />
  );
}
