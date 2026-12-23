"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { formatMoney } from '@dms/shared';

export function AllocationForm({ receiptId, unallocated, invoices }: { receiptId:string; unallocated:number; invoices:any[] }) {
  const [amounts, setAmounts] = useState<Record<string,string>>({});
  const [saving,setSaving]=useState(false);
  const router = useRouter();
  const total = Object.values(amounts).reduce((s,v)=>s+(Number(v)||0),0);
  return (<Card><CardHeader><CardTitle>Allocate to invoices</CardTitle></CardHeader><CardContent className="space-y-4">
    {invoices.length===0 ? <p className="text-sm text-muted-foreground">No open invoices for this retailer.</p> : (
      <Table><TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead className="text-end">Balance</TableHead><TableHead className="text-end">Allocate</TableHead></TableRow></TableHeader>
      <TableBody>{invoices.map((inv:any)=>(<TableRow key={inv.id}><TableCell className="font-mono text-xs">{inv.invoiceNo}</TableCell><TableCell>{String(inv.invoiceDate).slice(0,10)}</TableCell><TableCell className="text-end font-mono text-xs">{formatMoney(inv.balance)}</TableCell><TableCell className="text-end"><Input className="ml-auto w-32" type="number" step="0.01" min="0" max={Math.min(inv.balance, unallocated)} value={amounts[inv.id]??''} onChange={e=>setAmounts({...amounts,[inv.id]:e.target.value})} /></TableCell></TableRow>))}</TableBody></Table>
    )}
    <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Selected: {formatMoney(total)} / Unallocated: {formatMoney(unallocated)}</span>
      <Button disabled={saving || total<=0 || total>unallocated+0.0001} onClick={async ()=>{ setSaving(true); try{ const allocations = Object.entries(amounts).map(([invoiceId,amount])=>({invoiceId, amount:Number(amount)})).filter(a=>a.amount>0); const res=await fetch(`/api/sales/collections/${receiptId}/allocate`,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({allocations})}); const body=await res.json().catch(()=>null); if(!res.ok) throw new Error(body?.error?.message ?? 'Allocation failed'); toast.success('Receipt allocated'); router.refresh(); setAmounts({}); } catch(e:any){ toast.error(e.message);} finally{ setSaving(false);} }}>{saving?'Saving...':'Allocate'}</Button>
    </div>
  </CardContent></Card>);
}
