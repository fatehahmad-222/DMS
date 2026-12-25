import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { ArrowLeft } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { formatMoney } from '@dms/shared';
import { getSessionUser } from '@/lib/server-session';
import { AllocationForm } from './allocation-form';

async function load(id:string){ const {cookies,headers}=await import('next/headers'); const h=await headers(); const proto=h.get('x-forwarded-proto')??'http'; const host=h.get('x-forwarded-host')??h.get('host'); const cookie=(await cookies()).toString(); const res=await fetch(`${proto}://${host}/api/sales/collections/${id}`,{headers:{cookie},cache:'no-store'}); if(res.status===404) return null; if(!res.ok) throw new Error('Failed'); return (await res.json()).data; }

export default async function CollectionDetailPage({params}:{params:Promise<{id:string}>}){
  const user=await getSessionUser(); if(!user) redirect('/login');
  const {id}=await params; const data=await load(id); if(!data) notFound();
  return (<div className="mx-auto max-w-5xl space-y-6">
    <div className="flex items-center gap-3">
      <Button asChild variant="outline" size="icon"><Link href="/sales/collections"><ArrowLeft className="rtl:rotate-180"/></Link></Button>
      <div><h2 className="text-2xl font-semibold tracking-tight">{data.receiptNo}</h2><p className="text-sm text-muted-foreground">{data.retailerName}</p></div>
      <Badge className="ml-auto" variant={data.status==='posted'?'success':'warning'}>{data.status}</Badge>
      <Button asChild variant="outline"><Link href={`/sales/collections/${data.id}/edit`}>Edit</Link></Button>
      <PrintButton />
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Date</p><p className="font-medium">{String(data.receiptDate).slice(0,10)}</p></CardContent></Card>
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Method</p><p className="font-medium">{data.paymentMethod}</p></CardContent></Card>
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Amount</p><p className="font-medium">{formatMoney(data.amount)}</p></CardContent></Card>
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Unallocated</p><p className="font-medium">{formatMoney(data.unallocatedAmount)}</p></CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Allocations</CardTitle></CardHeader><CardContent>
      {data.allocations.length===0 ? <p className="text-sm text-muted-foreground">No allocations yet.</p> : (
        <Table><TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead className="text-end">Amount</TableHead></TableRow></TableHeader>
        <TableBody>{data.allocations.map((a:any)=>(<TableRow key={a.id}><TableCell className="font-mono text-xs">{a.invoiceNo}</TableCell><TableCell className="text-end font-mono text-xs">{formatMoney(a.amount)}</TableCell></TableRow>))}</TableBody></Table>
      )}
    </CardContent></Card>
    {data.unallocatedAmount > 0.0001 ? <AllocationForm receiptId={data.id} unallocated={data.unallocatedAmount} invoices={data.openInvoices} /> : null}
  </div>);
}
