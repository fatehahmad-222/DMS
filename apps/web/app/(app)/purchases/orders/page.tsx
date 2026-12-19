"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'poNo', label: 'PO no', format: 'mono' },
  { key: 'orderDate', label: 'Date', format: 'date' },
  { key: 'companyName', label: 'Company' },
  { key: 'supplierName', label: 'Supplier' },
  { key: 'expectedDate', label: 'Expected', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
];

export default function PurchaseOrdersPage() {
  return (
    <ResourceList
      title="Purchase orders"
      noun="purchase order"
      endpoint="/api/lists/purchase-orders"
      columns={columns}
      searchPlaceholder="Search PO no, company or supplier"
      addHref="/purchases/orders/new"
      addLabel="Add purchase order"
      rowHref={(row) => (row.id ? `/purchases/orders/${row.id}` : null)}
    />
  );
}
