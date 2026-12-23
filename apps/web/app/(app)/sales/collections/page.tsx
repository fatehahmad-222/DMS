"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'receiptNo', label: 'Receipt no', format: 'mono' },
  { key: 'receiptDate', label: 'Date', format: 'date' },
  { key: 'retailerName', label: 'Retailer' },
  { key: 'paymentMethod', label: 'Method' },
  { key: 'referenceNo', label: 'Reference' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'amount', label: 'Amount', align: 'end', format: 'money' },
  { key: 'unallocatedAmount', label: 'Unallocated', align: 'end', format: 'money' },
];

export default function CollectionsPage() {
  return (
    <ResourceList
      title="Collections"
      noun="collection"
      endpoint="/api/sales/collections"
      columns={columns}
      searchPlaceholder="Search receipt no or retailer"
      addHref="/sales/collections/new"
      addLabel="New collection"
      rowHref={(row) => `/sales/collections/${row.id}`}
    />
  );
}

