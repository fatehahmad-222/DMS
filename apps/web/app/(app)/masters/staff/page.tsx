"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'fullName', label: 'Name' },
  { key: 'designation', label: 'Designation' },
  { key: 'roleType', label: 'Role' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function StaffPage() {
  return (
    <ResourceList
      title="Staff"
      noun="staff member"
      endpoint="/api/lists/staff"
      columns={columns}
      searchPlaceholder="Search code, name, designation or email"
      addHref="/masters/staff/new"
      addLabel="Add staff"
      rowHref={(row) => `/masters/staff/${row.id}`}
    />
  );
}
