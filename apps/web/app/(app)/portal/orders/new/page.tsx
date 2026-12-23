"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { formatMoney } from '@dms/shared';

export default function PortalNewOrderPage(){
  const router=useRouter();
  const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false);
  const [products,setProducts]=useState<any[]>([]); const [qty,setQty]=useState<Record<string,string>>({}); const [notes,setNotes]=useState('');
  useEffect(()=>{(async()=>{ try{ const res=await fetch('/api/portal/catalog?pageSize=200',{credentials:'same-origin'}); const body=await res.json(); setProducts(body.data??[]);} finally{ setLoading(false);} })();},[]);
  const items = products.map(p=>({productId:p.id, qty:Number(qty[p.id]||0), p})).filter(x=>x.qty>0);
  const total = items.reduce((s,x)=>s + x.qty*Number(x.p.tradePrice||0),0);
  if(loading) return <div className="py-20 text-center">Loading...</div>;
  return (<div className="space-y-6">
    <div><h2 className="text-2xl font-semibold tracking-tight">Place order</h2><p className="text-sm text-muted-foreground">Select products and quantities.</p></div>
    <Card><CardHeader><CardTitle>Catalog</CardTitle></CardHeader><CardContent>
      <Table><TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Product</TableHead><TableHead className="text-end">Price</TableHead><TableHead className="text-end">Qty</TableHead></TableRow></TableHeader>
      <TableBody>{products.map((p:any)=>(<TableRow key={p.id}><TableCell className="font-mono text-xs">{p.code}</TableCell><TableCell>{p.name}</TableCell><TableCell className="text-end font-mono text-xs">{formatMoney(Number(p.tradePrice||0))}</TableCell><TableCell className="text-end"><Input className="ml-auto w-28" type="number" min="0" step="1" value={qty[p.id]??''} onChange={e=>setQty({...qty,[p.id]:e.target.value})}/></TableCell></TableRow>))}</TableBody></Table>
    </CardContent></Card>
    <Card><CardContent className="pt-6 space-y-4">
      <Input placeholder="Notes (optional)" value={notes} onChange={e=>setNotes(e.target.value)} />
      <div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Items: {items.length} ? Total: <span className="font-semibold text-foreground">{formatMoney(total)}</span></span>
      <Button disabled={saving || items.length===0} onClick={async ()=>{ setSaving(true); try{ const res=await fetch('/api/portal/orders',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({items:items.map(x=>({productId:x.productId,qty:x.qty})), notes:notes||null})}); const body=await res.json().catch(()=>null); if(!res.ok) throw new Error(body?.error?.message ?? 'Failed to place order'); toast.success('Order placed'); router.push('/portal/orders'); router.refresh(); } catch(e:any){ toast.error(e.message);} finally{ setSaving(false);} }}>{saving?'Placing...':'Place order'}</Button></div>
    </CardContent></Card>
  </div>);
}
