"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompact } from '@dms/shared';

export interface MonthPoint {
  month: string;
  count: number;
  total: number;
}

export interface TopRetailerPoint {
  code: string;
  name: string;
  balance: number;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  if (!year || !month) return key;
  return new Intl.DateTimeFormat('en-PK', { month: 'short', year: 'numeric' }).format(new Date(year, month - 1, 1));
}

/** Fill gaps between the first and last month so missing months show as zero. */
function monthRange(keys: string[]): string[] {
  if (keys.length === 0) return [];
  const sorted = [...keys].sort();
  const [startYear, startMonth] = sorted[0]!.split('-').map(Number) as [number, number];
  const [endYear, endMonth] = sorted[sorted.length - 1]!.split('-').map(Number) as [number, number];
  const out: string[] = [];
  const cursor = new Date(startYear, startMonth - 1, 1);
  const end = new Date(endYear, endMonth - 1, 1);
  let guard = 0;
  while (cursor <= end && guard < 120) {
    out.push(monthKey(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
    guard += 1;
  }
  return out;
}

function formatPkr(value: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function SalesCollectionsChart({
  sales,
  collections,
}: {
  sales: MonthPoint[];
  collections: MonthPoint[];
}) {
  const keys = monthRange([...sales.map((p) => p.month), ...collections.map((p) => p.month)]);
  const salesMap = new Map(sales.map((p) => [p.month, p.total]));
  const collectionsMap = new Map(collections.map((p) => [p.month, p.total]));
  const data = keys.map((key) => ({
    month: monthLabel(key),
    sales: salesMap.get(key) ?? 0,
    collections: collectionsMap.get(key) ?? 0,
  }));

  if (data.length === 0) {
    return <p className="py-16 text-center text-sm text-muted-foreground">No sales or collection data yet.</p>;
  }

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={56}
            tickFormatter={(value: number) => formatCompact(value)}
          />
          <Tooltip
            formatter={(value: number, name: string) => [formatPkr(Number(value)), name]}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="sales" name="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={36} />
          <Bar dataKey="collections" name="Collections" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopRetailersChart({ retailers }: { retailers: TopRetailerPoint[] }) {
  if (retailers.length === 0) {
    return <p className="py-16 text-center text-sm text-muted-foreground">No retailers with outstanding balance.</p>;
  }

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={retailers} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
          <XAxis
            type="number"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            tickFormatter={(value: number) => formatCompact(value)}
          />
          <YAxis
            type="category"
            dataKey="name"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={130}
          />
          <Tooltip
            formatter={(value: number) => [formatPkr(Number(value)), 'Balance']}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Bar dataKey="balance" name="Outstanding balance" fill="#f59e0b" radius={[0, 4, 4, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
