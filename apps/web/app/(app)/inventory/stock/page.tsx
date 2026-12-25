"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'productCode', label: 'Code', format: 'mono' },
  { key: 'productName', label: 'Product' },
  { key: 'warehouseName', label: 'Warehouse' },
  { key: 'qty', label: 'On hand', align: 'end', format: 'number' },
  { key: 'reservedQty', label: 'Reserved', align: 'end', format: 'number' },
  { key: 'available', label: 'Available', align: 'end', format: 'number' },
  { key: 'avgCost', label: 'Avg cost', align: 'end', format: 'money' },
  { key: 'stockValue', label: 'Value', align: 'end', format: 'money' },
];

export default function StockPage() {
  return (
    <ResourceList
      title="Stock on hand"
      noun="stock row"
      endpoint="/api/lists/stock"
      columns={columns}
      searchPlaceholder="Search product code, name or warehouse"
    />
  );
}
