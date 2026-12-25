"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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

interface RetailerRow {
  id: string;
  code: string;
  name: string;
  ownerName: string | null;
  phone: string | null;
  email: string | null;
  outletClass: string;
  creditLimit: number;
  creditDays: number;
  status: string;
  balance: number;
}

async function fetchApi<T>(path: string): Promise<{ data: T; meta?: { total?: number } }> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { data: T; meta?: { total?: number } };
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(value);
}

function statusVariant(status: string): 'success' | 'warning' | 'destructive' | 'muted' {
  if (status === 'active') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'blocked') return 'destructive';
  return 'muted';
}

export default function RetailersPage() {
  const [retailers, setRetailers] = useState<RetailerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const router = useRouter();
  const pageSize = 50;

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
    fetchApi<RetailerRow[]>(`/api/masters/retailers?${params.toString()}`)
      .then((result) => {
        if (!active) return;
        setRetailers(result.data ?? []);
        setTotal(result.meta?.total ?? result.data?.length ?? 0);
      })
      .catch(() => {
        if (active) setError('Could not load retailers. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, page, reloadKey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Retailers</h2>
          <p className="text-sm text-muted-foreground">
            {total} {total === 1 ? 'retailer' : 'retailers'} in your network.
          </p>
        </div>
        <Button asChild variant="default">
          <Link href="/masters/retailers/new">
            <Plus />
            Add retailer
          </Link>
        </Button>
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search code or name"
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
            <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
          ) : retailers.length === 0 ? (
            <div className="space-y-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                {query ? 'No retailers match this search.' : 'No retailers yet.'}
              </p>
              {!query ? (
                <Button asChild variant="outline">
                  <Link href="/masters/retailers/new">Add your first retailer</Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead className="text-end">Credit limit</TableHead>
                  <TableHead className="text-end">Credit days</TableHead>
                  <TableHead className="text-end">Balance</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {retailers.map((retailer) => (
                  <TableRow
                    key={retailer.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => router.push(`/masters/retailers/${retailer.id}`)}
                  >
                    <TableCell className="font-mono text-xs"><Link className="hover:underline" href={`/masters/retailers/${retailer.id}`} onClick={(event) => event.stopPropagation()}>{retailer.code}</Link></TableCell>
                    <TableCell className="font-medium">{retailer.name}</TableCell>
                    <TableCell className="text-muted-foreground">{retailer.ownerName || '—'}</TableCell>
                    <TableCell>{retailer.outletClass}</TableCell>
                    <TableCell className="text-end font-mono text-xs">
                      {formatMoney(retailer.creditLimit)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs">{retailer.creditDays}</TableCell>
                    <TableCell className="text-end font-mono text-xs">
                      {formatMoney(retailer.balance)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(retailer.status)}>{retailer.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {!loading && !error && total > pageSize ? (
            <div className="flex items-center justify-between gap-3 pt-2 text-sm text-muted-foreground">
              <span>
                Page {page} of {Math.max(1, Math.ceil(total / pageSize))}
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
                  disabled={page >= Math.ceil(total / pageSize)}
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
