import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { ArrowLeft } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { formatMoney } from '@dms/shared';
import { getSessionUser } from '@/lib/server-session';
import { getServerT } from '@/lib/server-preferences';
import { PostReturnButton } from './post-button';

async function load(id: string) {
  const { cookies, headers } = await import('next/headers');
  const h = await headers();
  const proto = h.get('x-forwarded-proto') ?? 'http';
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const cookie = (await cookies()).toString();
  const res = await fetch(`${proto}://${host}/api/sales/returns/${id}`, { headers: { cookie }, cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed');
  return (await res.json()).data;
}

export default async function ReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const { id } = await params;
  const data = await load(id);
  if (!data) notFound();
  const { t } = await getServerT();
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon"><Link href="/sales/returns"><ArrowLeft className="rtl:rotate-180" /></Link></Button>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{data.returnNo}</h2>
            <p className="text-sm text-muted-foreground">{data.retailerName} ? {data.invoiceNo}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={data.status === 'posted' ? 'success' : 'warning'}>{data.status}</Badge>
          <PrintButton />
          {data.status !== 'posted' ? <PostReturnButton id={data.id} /> : null}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Date</p><p className="font-medium">{String(data.returnDate).slice(0,10)}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Type</p><p className="font-medium">{data.returnType}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Warehouse</p><p className="font-medium">{data.warehouseName}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Total</p><p className="font-medium">{formatMoney(data.total)}</p></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Returned items</CardTitle></CardHeader><CardContent>
        <Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-end">Qty</TableHead><TableHead className="text-end">Unit price</TableHead><TableHead className="text-end">Tax</TableHead><TableHead className="text-end">Line total</TableHead><TableHead>Condition</TableHead></TableRow></TableHeader>
        <TableBody>{data.lines.map((l:any)=>(<TableRow key={l.id}><TableCell><div className="font-medium">{l.productName}</div><div className="text-xs text-muted-foreground font-mono">{l.productCode}</div></TableCell><TableCell className="text-end font-mono text-xs">{l.qty}</TableCell><TableCell className="text-end font-mono text-xs">{formatMoney(l.unitPrice)}</TableCell><TableCell className="text-end font-mono text-xs">{formatMoney(l.taxAmount)}</TableCell><TableCell className="text-end font-mono text-xs">{formatMoney(l.lineTotal)}</TableCell><TableCell>{l.condition}</TableCell></TableRow>))}</TableBody></Table>
        {data.notes ? <p className="mt-4 text-sm text-muted-foreground">Notes: {data.notes}</p> : null}
      </CardContent></Card>
    </div>
  );
}
