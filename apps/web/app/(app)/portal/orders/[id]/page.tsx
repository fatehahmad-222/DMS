import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { formatMoney } from '@dms/shared';
import { getSessionUser } from '@/lib/server-session';
async function load(id:string){ const {cookies,headers}=await import('next/headers'); const h=await headers(); const proto=h.get('x-forwarded-proto')??'http'; const host=h.get('x-forwarded-host')??h.get('host'); const cookie=(await cookies()).toString(); const res=await fetch(`${proto}://${host}/api/portal/orders/${id}`,{headers:{cookie},cache:'no-store'}); if(res.status===404) return null; if(!res.ok) throw new Error('Failed'); return (await res.json()).data; }
export default async function PortalOrderDetailPage({params}:{params:Promise<{id:string}>}){
  const user=await getSessionUser(); if(!user) redirect('/login'); const {id}=await params; const data=await load(id); if(!data) notFound();
  return (<div className="mx-auto max-w-5xl space-y-6">
    <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-3"><Button asChild variant="outline" size="icon"><Link href="/portal/orders"><ArrowLeft className="rtl:rotate-180"/></Link></Button><div><h2 className="text-2xl font-semibold tracking-tight">{data.orderNo}</h2><p className="text-sm text-muted-foreground">{data.retailerName}</p></div></div><Badge variant={data.status==='delivered'?'success':data.status==='cancelled'?'destructive':'warning'}>{data.status}</Badge>
<PrintButton />
</div>
    <Card><CardHeader><CardTitle>Lines</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader><TableBody>{data.lines.map((l:any)=>(<TableRow key={l.id}><TableCell>{l.productCode?l.productCode+' - ':''}{l.productName}</TableCell><TableCell className="text-right">{l.qty}</TableCell><TableCell className="text-right">{formatMoney(l.unitPrice)}</TableCell><TableCell className="text-right">{formatMoney(l.lineTotal)}</TableCell></TableRow>))}</TableBody></Table><div className="mt-4 ml-auto max-w-xs space-y-1 text-sm"><div className="flex justify-between font-semibold"><span>Total</span><span>{formatMoney(data.total)}</span></div></div></CardContent></Card>
  </div>);
}
