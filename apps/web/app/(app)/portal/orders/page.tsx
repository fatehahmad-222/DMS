"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'orderNo', label: 'Order no', format: 'mono' },
  { key: 'orderDate', label: 'Date', format: 'date' },
  { key: 'creditStatus', label: 'Credit' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
];

export default function PortalOrdersPage() {
  return (
    <ResourceList
      title="My orders"
      noun="order"
      endpoint="/api/portal/orders"
      columns={columns}
      searchPlaceholder="Search order no or status"
      addHref="/portal/orders/new"
      addLabel="Place order"
      rowHref={(row) => `/portal/orders/${row.id}`}
    />
  );
}
