"use client";

import { useEffect, useState } from 'react';
import {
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
}

async function fetchApi<T>(path: string): Promise<T | null> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return (body as { data?: T }).data ?? null;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function ReportsPage() {
  const [data, setData] = useState<ReportsData>({
    monthlySales: [],
    monthlyCollections: [],
    topRetailers: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const result = await fetchApi<ReportsData>('/api/v1/reports');
        setData(result ?? { monthlySales: [], monthlyCollections: [], topRetailers: [] });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  const latestSale = data.monthlySales[data.monthlySales.length - 1];
  const latestColl = data.monthlyCollections[data.monthlyCollections.length - 1];
  const totalBalance = data.topRetailers.reduce((s, r) => s + Number(r.balance), 0);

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
            <CardTitle className="text-xs text-muted-foreground">Monthly sales</CardTitle>
            <div className="text-2xl font-semibold">
              {latestSale ? formatMoney(Number(latestSale.total)) : '—'}
            </div>
            <div className="text-xs text-muted-foreground">
              {latestSale?.count ?? 0} invoices · {latestSale?.month ?? '—'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Monthly collections</CardTitle>
            <div className="text-2xl font-semibold">
              {latestColl ? formatMoney(Number(latestColl.total)) : '—'}
            </div>
            <div className="text-xs text-muted-foreground">
              {latestColl?.count ?? 0} receipts · {latestColl?.month ?? '—'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Outstanding balance</CardTitle>
            <div className="text-2xl font-semibold text-destructive">
              {formatMoney(totalBalance)}
            </div>
            <div className="text-xs text-muted-foreground">
              {data.topRetailers.length} retailers with balance
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2">
            <CardTitle className="text-xs text-muted-foreground">Top retailer</CardTitle>
            <div className="text-2xl font-semibold">
              {data.topRetailers[0]?.name ?? '—'}
            </div>
            <div className="text-xs text-muted-foreground">
              {data.topRetailers[0]?.code ?? '—'}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Top retailers</CardTitle>
        </CardHeader>
        <CardContent>
          <RetailersTable retailers={data.topRetailers} />
        </CardContent>
      </Card>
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
