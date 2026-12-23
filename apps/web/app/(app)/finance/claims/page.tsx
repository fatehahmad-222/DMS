"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'claimNo', label: 'Claim no', format: 'mono' },
  { key: 'companyName', label: 'Company' },
  { key: 'claimType', label: 'Type' },
  { key: 'claimDate', label: 'Date', format: 'date' },
  { key: 'deadlineDate', label: 'Deadline', format: 'date' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'approvedAmount', label: 'Approved', align: 'end', format: 'money' },
  { key: 'settledAmount', label: 'Settled', align: 'end', format: 'money' },
];

export default function ClaimsPage() {
  return (
    <ResourceList
      title="Claims"
      noun="claim"
      endpoint="/api/finance/claims"
      columns={columns}
      searchPlaceholder="Search claim no, company or type"
    />
  );
}
