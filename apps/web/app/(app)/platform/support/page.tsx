"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'subject', label: 'Subject' },
  { key: 'tenantName', label: 'Organization' },
  { key: 'retailerName', label: 'Retailer' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'createdAt', label: 'Created', format: 'datetime' },
];

export default function PlatformSupportPage() {
  return (
    <ResourceList
      title="Support"
      noun="ticket"
      endpoint="/api/lists/support"
      columns={columns}
      searchPlaceholder="Search subject, organization or retailer"
      emptyText="No support tickets yet."
    />
  );
}
