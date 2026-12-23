import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@dms/ui';
import { ArrowLeft } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { formatMoney } from '@dms/shared';
import { getSessionUser } from '@/lib/server-session';
import { ClaimActions } from './actions';
async function load(id:string){ const {cookies,headers}=await import('next/headers'); const h=await headers(); const proto=h.get('x-forwarded-proto')??'http'; const host=h.get('x-forwarded-host')??h.get('host'); const cookie=(await cookies()).toString(); const res=await fetch(`${proto}://${host}/api/finance/claims/${id}`,{headers:{cookie},cache:'no-store'}); if(res.status===404) return null; if(!res.ok) throw new Error('Failed'); return (await res.json()).data; }
export default async function ClaimDetailPage({params}:{params:Promise<{id:string}>}){
  const user=await getSessionUser(); if(!user) redirect('/login'); const {id}=await params; const data=await load(id); if(!data) notFound();
  return (<div className="mx-auto max-w-4xl space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Button asChild variant="outline" size="icon"><Link href="/finance/claims"><ArrowLeft className="rtl:rotate-180"/></Link></Button><div><h2 className="text-2xl font-semibold tracking-tight">{data.claimNo}</h2><p className="text-sm text-muted-foreground">{data.companyName}</p></div></div><Badge variant={data.status==='settled'?'success':data.status==='rejected'?'destructive':'warning'}>{data.status}</Badge>
<PrintButton />
</div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Type</p><p className="font-medium">{data.claimType}</p></CardContent></Card>
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Date</p><p className="font-medium">{String(data.claimDate).slice(0,10)}</p></CardContent></Card>
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Amount</p><p className="font-medium">{formatMoney(data.subtotal)}</p></CardContent></Card>
      <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Settled</p><p className="font-medium">{formatMoney(data.settledAmount)}</p></CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Workflow</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Deadline: {data.deadlineDate?String(data.deadlineDate).slice(0,10):'-'} ? Approved: {formatMoney(data.approvedAmount)}</p>{data.notes?<p className="text-sm">Notes: {data.notes}</p>:null}<ClaimActions id={data.id} status={data.status} /></CardContent></Card>
  </div>);
}
