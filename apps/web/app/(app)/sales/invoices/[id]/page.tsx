"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Badge,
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
import { ArrowLeft } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { statusTone } from '@dms/shared';

interface InvoiceDetail {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  status: string;
  deliveryStatus: string;
  retailerCode: string;
  retailerName: string;
  retailerPhone: string;
  branchName: string;
  warehouseName: string;
  subtotal: number;
  discountAmount: number;
  schemeDiscount: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  balance: number;
  notes: string;
}

interface InvoiceLine {
  id: string;
  productCode: string;
  productName: string;
  qty: number;
  unitPrice: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

function money(value: number): string {
  return new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', maximumFractionDigits: 2 }).format(value);
}

function formatDate(value: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: '2-digit' }).format(date);
}

function badgeVariant(status: string) {
  const tone = statusTone(status);
  if (tone === 'danger') return 'destructive' as const;
  return tone;
}

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/sales/invoices/${id}`, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
        return body as { data: { invoice: InvoiceDetail; lines: InvoiceLine[] } };
      })
      .then((result) => {
        if (!active) return;
        setInvoice(result.data.invoice);
        setLines(result.data.lines ?? []);
      })
      .catch((e: any) => {
        if (active) setError(e?.message ?? 'Could not load invoice.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) return <p className="py-20 text-center text-sm text-muted-foreground">Loading…</p>;
  if (error || !invoice) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-sm text-destructive">{error ?? 'Invoice not found.'}</p>
        <Button asChild variant="outline">
          <Link href="/sales/invoices">Back to invoices</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
            <Link href="/sales/invoices">
              <ArrowLeft className="h-4 w-4" />
              Invoices
            </Link>
          </Button>
          <h2 className="text-2xl font-semibold tracking-tight">{invoice.invoiceNo}</h2>
          <p className="text-sm text-muted-foreground">
            {formatDate(invoice.invoiceDate)} · {invoice.retailerCode} — {invoice.retailerName}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={badgeVariant(invoice.status)}>{invoice.status}</Badge>
          <Badge variant="muted">{invoice.deliveryStatus}</Badge>
          <Button asChild variant="outline">
            <Link href={`/sales/invoices/${invoice.id}/edit`}>Edit</Link>
          </Button>
          <PrintButton />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Retailer</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-medium">{invoice.retailerName}</p>
            <p className="text-sm text-muted-foreground">{invoice.retailerPhone}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Due date</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-medium">{formatDate(invoice.dueDate)}</p>
            <p className="text-sm text-muted-foreground">{invoice.branchName}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold">{money(invoice.total)}</p>
            <p className="text-sm text-muted-foreground">Paid {money(invoice.paidAmount)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Balance</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold">{money(invoice.balance)}</p>
            <p className="text-sm text-muted-foreground">{invoice.warehouseName}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Items</CardTitle>
        </CardHeader>
        <CardContent>
          {lines.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No lines on this invoice.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-end">Qty</TableHead>
                    <TableHead className="text-end">Unit price</TableHead>
                    <TableHead className="text-end">Discount</TableHead>
                    <TableHead className="text-end">Tax</TableHead>
                    <TableHead className="text-end">Line total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="font-mono text-xs">{line.productCode}</TableCell>
                      <TableCell className="font-medium">{line.productName}</TableCell>
                      <TableCell className="text-end tabular-nums">{line.qty}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(line.unitPrice)}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(line.discountAmount)}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(line.taxAmount)}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(line.lineTotal)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{money(invoice.subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Discount</span>
            <span className="tabular-nums">{money(invoice.discountAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Scheme discount</span>
            <span className="tabular-nums">{money(invoice.schemeDiscount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Tax</span>
            <span className="tabular-nums">{money(invoice.taxAmount)}</span>
          </div>
          <div className="flex justify-between border-t pt-1.5 font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{money(invoice.total)}</span>
          </div>
          {invoice.notes ? <p className="pt-2 text-muted-foreground">Notes: {invoice.notes}</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
