"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Price list' },
  { key: 'companyName', label: 'Company' },
  { key: 'outletClass', label: 'Outlet class' },
  { key: 'validFrom', label: 'From', format: 'date' },
  { key: 'validTo', label: 'To', format: 'date' },
  { key: 'version', label: 'Version', align: 'end', format: 'number' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function PriceListsPage() {
  return (
    <ResourceList
      title="Price lists"
      noun="price list"
      endpoint="/api/lists/price-lists"
      columns={columns}
      searchPlaceholder="Search code, name or company"
      addHref="/masters/price-lists/new"
      addLabel="Add price list"
      rowHref={(row) => `/masters/price-lists/${row.id}`}
    />
  );
}
