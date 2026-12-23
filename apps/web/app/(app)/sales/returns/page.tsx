"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'returnNo', label: 'Return no', format: 'mono' },
  { key: 'returnDate', label: 'Date', format: 'date' },
  { key: 'retailerName', label: 'Retailer' },
  { key: 'returnType', label: 'Type' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
];

export default function SalesReturnsPage() {
  return (
    <ResourceList
      title="Returns"
      noun="return"
      endpoint="/api/sales/returns"
      columns={columns}
      searchPlaceholder="Search return no or retailer"
      addHref="/sales/returns/new"
      addLabel="New return"
      rowHref={(row) => `/sales/returns/${row.id}`}
    />
  );
}
