"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'createdAt', label: 'Time', format: 'datetime' },
  { key: 'userName', label: 'User' },
  { key: 'action', label: 'Action' },
  { key: 'entityType', label: 'Entity' },
  { key: 'ip', label: 'IP address', format: 'mono' },
];

export default function AuditPage() {
  return (
    <ResourceList
      title="Audit log"
      noun="entry"
      endpoint="/api/lists/audit"
      columns={columns}
      searchPlaceholder="Search user, action or entity"
      emptyText="No audit entries yet."
    />
  );
}
