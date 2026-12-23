"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'createdAt', label: 'Requested', format: 'datetime' },
  { key: 'title', label: 'Request' },
  { key: 'entityType', label: 'Entity' },
  { key: 'requestedByName', label: 'Requested by' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function ApprovalsPage() {
  return (
    <ResourceList
      title="Approvals"
      noun="approval"
      endpoint="/api/settings/approvals"
      columns={columns}
      searchPlaceholder="Search title, entity or requester"
      emptyText="No approvals waiting."
      rowHref={(row) => `/settings/approvals/${row.id}`}
    />
  );
}
