import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@dms/ui';
import { getSessionUser } from '@/lib/server-session';
import { ApprovalActions } from './actions';
async function load(id:string){ const {cookies,headers}=await import('next/headers'); const h=await headers(); const proto=h.get('x-forwarded-proto')??'http'; const host=h.get('x-forwarded-host')??h.get('host'); const cookie=(await cookies()).toString(); const res=await fetch(`${proto}://${host}/api/settings/approvals/${id}`,{headers:{cookie},cache:'no-store'}); if(res.status===404) return null; if(!res.ok) throw new Error('Failed'); return (await res.json()).data; }
export default async function ApprovalDetailPage({params}:{params:Promise<{id:string}>}){
  const user=await getSessionUser(); if(!user) redirect('/login'); const {id}=await params; const data=await load(id); if(!data) notFound();
  return (<div className="mx-auto max-w-4xl space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Button asChild variant="outline" size="icon"><Link href="/settings/approvals"><ArrowLeft className="rtl:rotate-180"/></Link></Button><div><h2 className="text-2xl font-semibold tracking-tight">{data.title}</h2><p className="text-sm text-muted-foreground">{data.entityType} ? requested by {data.requestedByName}</p></div></div><Badge variant={data.status==='approved'?'success':data.status==='rejected'?'destructive':'warning'}>{data.status}</Badge></div>
    <Card><CardHeader><CardTitle>Request</CardTitle></CardHeader><CardContent className="space-y-3"><pre className="overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(data.payload ?? {}, null, 2)}</pre>{data.status==='pending'?<ApprovalActions id={data.id}/>:<p className="text-sm text-muted-foreground">This request has been {data.status}.</p>}</CardContent></Card>
  </div>);
}
