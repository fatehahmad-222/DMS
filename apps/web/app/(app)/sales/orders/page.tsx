"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'orderNo', label: 'Order no', format: 'mono' },
  { key: 'orderDate', label: 'Date', format: 'date' },
  { key: 'retailerName', label: 'Retailer' },
  { key: 'creditStatus', label: 'Credit' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
];

export default function SalesOrdersPage() {
  return (
    <ResourceList
      title="Orders"
      noun="order"
      endpoint="/api/sales/orders"
      columns={columns}
      searchPlaceholder="Search order no or retailer"
      addHref="/sales/orders/new"
      addLabel="New order"
      rowHref={(row) => `/sales/orders/${row.id}`}
    />
  );
}
