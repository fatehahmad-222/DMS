"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'receiptNo', label: 'Receipt #', format: 'mono' },
  { key: 'receiptDate', label: 'Date', format: 'date' },
  { key: 'retailerName', label: 'Customer' },
  { key: 'paymentMethod', label: 'Method' },
  { key: 'referenceNo', label: 'Reference' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'amount', label: 'Amount', align: 'end', format: 'money' },
  { key: 'unallocatedAmount', label: 'Unallocated', align: 'end', format: 'money' },
];

export default function CollectionsPage() {
  return (
    <ResourceList
      title="Receive money"
      noun="payment"
      endpoint="/api/sales/collections"
      columns={columns}
      searchPlaceholder="Search by receipt # or customer"
      addHref="/sales/collections/new"
      addLabel="Receive money"
      rowHref={(row) => `/sales/collections/${row.id}`}
    />
  );
}

