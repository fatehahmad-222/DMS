"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'fullName', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'roles', label: 'Roles' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'lastLoginAt', label: 'Last login', format: 'datetime' },
];

export default function UsersPage() {
  return (
    <ResourceList
      title="Users and roles"
      noun="user"
      endpoint="/api/settings/users"
      columns={columns}
      searchPlaceholder="Search name, email or phone"
      addHref="/settings/users/new"
      addLabel="Add user"
      rowHref={(row) => `/settings/users/${row.id}`}
    />
  );
}
