"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { statusTone } from '@dms/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dms/ui';
import { Plus, Search } from 'lucide-react';

export interface ListColumn {
  key: string;
  label: string;
  align?: 'end';
  format?: 'text' | 'mono' | 'money' | 'number' | 'date' | 'datetime' | 'badge' | 'percent';
}

type Row = Record<string, unknown>;

export interface ResourceListProps {
  title: string;
  noun: string;
  endpoint: string;
  columns: ListColumn[];
  searchPlaceholder?: string;
  addHref?: string;
  addLabel?: string;
  emptyText?: string;
  rowHref?: (row: Row) => string | null | undefined;
  pageSize?: number;
}

function formatMoney(value: unknown): string {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: '2-digit' }).format(date);
}

function badgeVariant(status: unknown): 'success' | 'warning' | 'destructive' | 'info' | 'muted' {
  const tone = statusTone(status == null ? '' : String(status));
  if (tone === 'danger') return 'destructive';
  if (tone === 'success' || tone === 'warning' || tone === 'info') return tone;
  return 'muted';
}

const statusLabels: Record<string, string> = {
  draft: 'Draft',
  posted: 'Done',
  paid: 'Paid',
  partial: 'Part paid',
  partially_approved: 'Part approved',
  overdue: 'Overdue',
  pending: 'Pending',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  active: 'Active',
  inactive: 'Inactive',
  completed: 'Done',
  cleared: 'Cleared',
  settled: 'Settled',
  received: 'Received',
  delivered: 'Delivered',
  open: 'Open',
};

function statusLabel(value: unknown): string {
  const raw = String(value ?? '').trim();
  const key = raw.toLowerCase();
  if (statusLabels[key]) return statusLabels[key]!;
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function renderCell(value: unknown, format: ListColumn['format']) {
  if (value === null || value === undefined || value === '') return '-';
  switch (format) {
    case 'money':
      return formatMoney(value);
    case 'date':
      return formatDate(value);
    case 'datetime': {
      const date = new Date(String(value));
      if (Number.isNaN(date.getTime())) return String(value);
      return new Intl.DateTimeFormat('en-GB', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(date);
    }
    case 'number':
      return new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(Number(value ?? 0));
    case 'percent':
      return `${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(Number(value ?? 0))}%`;
    case 'badge':
      return <Badge variant={badgeVariant(value)}>{statusLabel(value)}</Badge>;
    case 'mono':
      return <span className="font-mono text-xs">{String(value)}</span>;
    default:
      return String(value);
  }
}

export function ResourceList({
  title,
  noun,
  endpoint,
  columns,
  searchPlaceholder = 'Search',
  addHref,
  addLabel = 'Add',
  emptyText,
  rowHref,
  pageSize = 50,
}: ResourceListProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sort: 'recent',
    });
    if (query) params.set('search', query);
    fetch(`${endpoint}?${params.toString()}`, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as { data?: Row[]; meta?: { total?: number } };
      })
      .then((result) => {
        if (!active) return;
        setRows(result.data ?? []);
        setTotal(result.meta?.total ?? result.data?.length ?? 0);
      })
      .catch(() => {
        if (active) setError('Could not load this list. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [endpoint, noun, page, pageSize, query, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {total} {total === 1 ? noun.toLowerCase() : `${noun.toLowerCase()}s`} found.
          </p>
        </div>
        {addHref ? (
          <Button asChild variant="default">
            <Link href={addHref}>
              <Plus />
              {addLabel}
            </Link>
          </Button>
        ) : null}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={searchPlaceholder}
              className="pl-9"
            />
          </div>

          {error ? (
            <div className="space-y-3 py-10 text-center">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </Button>
            </div>
          ) : loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading...</p>
          ) : rows.length === 0 ? (
            <div className="space-y-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                {query
                  ? 'Nothing matches your search.'
                  : (emptyText ?? `No ${noun.toLowerCase()}s yet.`)}
              </p>
              {!query && addHref ? (
                <Button asChild variant="outline">
                  <Link href={addHref}>{addLabel}</Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {columns.map((column) => (
                      <TableHead key={column.key} className={column.align === 'end' ? 'text-end' : undefined}>
                        {column.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, index) => {
                    const href = rowHref ? rowHref(row) : null;
                    return (
                      <TableRow
                        key={String(row.id ?? index)}
                        className={href ? 'cursor-pointer hover:bg-muted/50' : undefined}
                        onClick={href ? () => router.push(href) : undefined}
                      >
                        {columns.map((column, colIndex) => (
                          <TableCell
                            key={column.key}
                            className={
                              column.align === 'end'
                                ? 'text-end tabular-nums'
                                : column.format === 'mono'
                                  ? 'font-mono text-xs'
                                  : undefined
                            }
                          >
                            {colIndex === 0 && href ? (
                              <Link
                                className="font-medium hover:underline"
                                href={href}
                                onClick={(event) => event.stopPropagation()}
                              >
                                {renderCell(row[column.key], column.format)}
                              </Link>
                            ) : (
                              renderCell(row[column.key], column.format)
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {!loading && !error && total > pageSize ? (
            <div className="flex items-center justify-between gap-3 pt-2 text-sm text-muted-foreground">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
