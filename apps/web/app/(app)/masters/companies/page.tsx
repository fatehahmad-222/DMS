"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Company' },
  { key: 'shortName', label: 'Short name' },
  { key: 'city', label: 'City' },
  { key: 'phone', label: 'Phone' },
  { key: 'paymentTermsDays', label: 'Credit days', align: 'end', format: 'number' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function CompaniesPage() {
  return (
    <ResourceList
      title="Companies"
      noun="company"
      endpoint="/api/lists/companies"
      columns={columns}
      searchPlaceholder="Search code, name or city"
      addHref="/masters/companies/new"
      addLabel="Add company"
      rowHref={(row) => `/masters/companies/${row.id}`}
    />
  );
}
