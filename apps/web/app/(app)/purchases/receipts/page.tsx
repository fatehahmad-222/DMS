"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'grnNo', label: 'GRN no', format: 'mono' },
  { key: 'receiptDate', label: 'Date', format: 'date' },
  { key: 'companyName', label: 'Company' },
  { key: 'supplierName', label: 'Supplier' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'total', label: 'Total', align: 'end', format: 'money' },
];

export default function GoodsReceiptsPage() {
  return (
    <ResourceList
      title="Goods receipts"
      noun="goods receipt"
      endpoint="/api/lists/goods-receipts"
      columns={columns}
      searchPlaceholder="Search GRN no, company or supplier"
      addHref="/purchases/receipts/new"
      addLabel="Add goods receipt"
      rowHref={(row) => (row.id ? `/purchases/receipts/${row.id}` : null)}
    />
  );
}
