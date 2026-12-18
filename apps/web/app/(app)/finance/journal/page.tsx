"use client";

import { ResourceList, type ListColumn } from '@/components/resource-list';

const columns: ListColumn[] = [
  { key: 'entryNo', label: 'Entry no', format: 'mono' },
  { key: 'entryDate', label: 'Date', format: 'date' },
  { key: 'memo', label: 'Memo' },
  { key: 'sourceType', label: 'Source' },
  { key: 'status', label: 'Status', format: 'badge' },
  { key: 'totalDebit', label: 'Debit', align: 'end', format: 'money' },
  { key: 'totalCredit', label: 'Credit', align: 'end', format: 'money' },
];

export default function JournalPage() {
  return (
    <ResourceList
      title="Journal"
      noun="entry"
      endpoint="/api/lists/journal"
      columns={columns}
      searchPlaceholder="Search entry no, memo or source"
    />
  );
}
