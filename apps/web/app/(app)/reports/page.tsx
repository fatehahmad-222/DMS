"use client";

import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dms/ui';
import { SalesCollectionsChart, TopRetailersChart } from './charts';

interface MonthlyPoint {
  month: string;
  count: number;
  total: string;
}

interface TopRetailer {
  code: string;
  name: string;
  balance: string;
}

interface ReportsData {
  monthlySales: MonthlyPoint[];
  monthlyCollections: MonthlyPoint[];
  topRetailers: TopRetailer[];
  outstandingTotal: string;
  retailersWithBalance: number;
}

const EMPTY: ReportsData = {
  monthlySales: [],
  monthlyCollections: [],
  topRetailers: [],
  outstandingTotal: '0',
  retailersWithBalance: 0,
};

async function fetchApi<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return (body as { data?: T }).data ?? (null as T);
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(value);
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  if (!year || !month) return key || '—';
  return new Intl.DateTimeFormat('en-PK', { month: 'short', year: 'numeric' }).format(new Date(year, month - 1, 1));
}

export default function ReportsPage() {
  const [data, setData] = useState<ReportsData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const result = await fetchApi<ReportsData>('/api/reports');
        if (active) setData(result ?? EMPTY);
      } catch {
        if (active) setError('Could not load the report. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  if (error) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
          Try again
        </Button>
      </div>
    );
  }

  const latestSale = data.monthlySales[data.monthlySales.length - 1];
  const latestColl = data.monthlyCollections[data.monthlyCollections.length - 1];
  const totalBalance = Number(data.outstandingTotal ?? 0);

  const chartSales = data.monthlySales.map((point) => ({
    month: point.month,
    count: point.count,
    total: Number(point.total),
  }));
  const chartCollections = data.monthlyCollections.map((point) => ({
    month: point.month,
    count: point.count,
    total: Number(point.total),
  }));
  const chartRetailers = data.topRetailers.slice(0, 5).map((retailer) => ({
    code: retailer.code,
    name: retailer.name,
    balance: Number(retailer.balance),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Reports</h2>
          <p className="text-sm text-muted-foreground">Sales and collection summary.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Latest month sales</CardTitle>
            <div className="text-2xl font-semibold">
              {latestSale ? formatMoney(Number(latestSale.total)) : '—'}
            </div>
            <div className="text-xs text-muted-foreground">
              {latestSale ? `${latestSale.count} invoices · ${monthLabel(latestSale.month)}` : 'No sales yet'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Latest month collections</CardTitle>
            <div className="text-2xl font-semibold">
              {latestColl ? formatMoney(Number(latestColl.total)) : '—'}
            </div>
            <div className="text-xs text-muted-foreground">
              {latestColl
                ? `${latestColl.count} receipts · ${monthLabel(latestColl.month)}`
                : 'No collections yet'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Outstanding balance</CardTitle>
            <div className="text-2xl font-semibold text-destructive">{formatMoney(totalBalance)}</div>
            <div className="text-xs text-muted-foreground">
              {data.retailersWithBalance} {data.retailersWithBalance === 1 ? 'retailer' : 'retailers'} with balance
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Top retailer</CardTitle>
            <div className="text-2xl font-semibold">{data.topRetailers[0]?.name ?? '—'}</div>
            <div className="text-xs text-muted-foreground">
              {data.topRetailers[0]
                ? `${data.topRetailers[0].code} · ${formatMoney(Number(data.topRetailers[0].balance))}`
                : '—'}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sales vs collections (6 months)</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesCollectionsChart sales={chartSales} collections={chartCollections} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top retailers by outstanding balance</CardTitle>
          </CardHeader>
          <CardContent>
            <TopRetailersChart retailers={chartRetailers} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top retailers</CardTitle>
          </CardHeader>
          <CardContent>
            <RetailersTable retailers={data.topRetailers} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function RetailersTable({ retailers }: { retailers: TopRetailer[] }) {
  if (retailers.length === 0) {
    return <p className="text-sm text-muted-foreground">No retailers with outstanding balance.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Code</TableHead>
          <TableHead>Name</TableHead>
          <TableHead className="text-end">Balance</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {retailers.map((r) => (
          <TableRow key={r.code}>
            <TableCell className="font-mono text-xs">{r.code}</TableCell>
            <TableCell>{r.name}</TableCell>
            <TableCell className="text-end font-mono text-xs">
              {formatMoney(Number(r.balance))}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
