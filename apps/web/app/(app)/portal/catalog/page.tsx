"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Product' },
  { key: 'categoryName', label: 'Category' },
  { key: 'packSize', label: 'Pack size', align: 'end', format: 'number' },
  { key: 'tradePrice', label: 'Price', align: 'end', format: 'money' },
  { key: 'mrp', label: 'MRP', align: 'end', format: 'money' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function PortalCatalogPage() {
  return (
    <ResourceList
      title="Catalog"
      noun="product"
      endpoint="/api/lists/portal-catalog"
      columns={columns}
      searchPlaceholder="Search code, name or category"
    />
  );
}
