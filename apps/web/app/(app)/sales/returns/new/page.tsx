"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@dms/shared';

type Opt = { id: string; name: string; code?: string };
type Product = Opt & { tradePrice: number };
type Invoice = { id: string; invoiceNo: string; retailerId: string; retailerName: string; warehouseId?: string|null };

export default function NewReturnPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [lookups, setLookups] = useState<{retailers:Opt[]; products:Product[]; branches:Opt[]; warehouses:Opt[]; invoices:Invoice[]}>({retailers:[],products:[],branches:[],warehouses:[],invoices:[]});
  const [form, setForm] = useState({ branchId:'', warehouseId:'', retailerId:'', invoiceId:'', returnDate: new Date().toISOString().slice(0,10), returnType:'good', notes:'' });
  const [lines, setLines] = useState([{ productId:'', qty:1, unitPrice:0, taxAmount:0, condition:'good' }]);
  const [saving, setSaving] = useState(false);

  useEffect(()=>{ (async()=>{
    try {
      const [r,p,b,w,i] = await Promise.all([
        fetch('/api/masters/retailers?pageSize=200',{credentials:'same-origin'}).then(r=>r.json()),
        fetch('/api/masters/products?pageSize=200',{credentials:'same-origin'}).then(r=>r.json()),
        fetch('/api/masters/branches?pageSize=50',{credentials:'same-origin'}).then(r=>r.json()),
        fetch('/api/masters/warehouses?pageSize=50',{credentials:'same-origin'}).then(r=>r.json()),
        fetch('/api/sales/invoices?pageSize=100',{credentials:'same-origin'}).then(r=>r.json()),
      ]);
      setLookups({ retailers:r.data??[], products:(p.data??[]).map((x:any)=>({id:x.id,name:x.name,code:x.code,tradePrice:Number(x.tradePrice??0)})), branches:b.data??[], warehouses:w.data??[], invoices:(i.data??[]).map((x:any)=>({id:x.id,invoiceNo:x.invoiceNo,retailerId:x.retailerId,retailerName:x.retailerName,warehouseId:x.warehouseId})) });
    } finally { setLoading(false); }
  })(); },[]);

  const filteredInvoices = lookups.invoices.filter(i => !form.retailerId || i.retailerId === form.retailerId);
  const total = lines.reduce((s,l)=>s + (Number(l.qty)||0)*(Number(l.unitPrice)||0) + (Number(l.taxAmount)||0), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.branchId || !form.warehouseId || !form.retailerId || !form.invoiceId) { toast.error('Select branch, warehouse, retailer and invoice'); return; }
    if (lines.some(l=>!l.productId || Number(l.qty)<=0)) { toast.error('Complete all lines'); return; }
    setSaving(true);
    try {
      const payload = { ...form, lines: lines.map(l=>({ ...l, qty:Number(l.qty), unitPrice:Number(l.unitPrice), taxAmount:Number(l.taxAmount)||0, condition:l.condition||form.returnType })) };
      const res = await apiFetch<{id:string}>('/api/sales/returns',{ method:'POST', body: JSON.stringify(payload) });
      toast.success('Return created');
      router.push(`/sales/returns/${res.id}`);
    } catch (err:any) { toast.error(err?.message ?? 'Failed to create return'); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="py-20 text-center">Loading...</div>;
  return (
    <form onSubmit={submit} className="space-y-6">
      <div><h2 className="text-2xl font-semibold tracking-tight">New return</h2><p className="text-sm text-muted-foreground">Record a sales return (draft, then post).</p></div>
      <Card><CardHeader><CardTitle>Return details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div><Label>Retailer</Label><Select value={form.retailerId} onChange={e=>setForm({...form, retailerId:e.target.value, invoiceId:''})}><option value="">Select retailer</option>{lookups.retailers.map(r=><option key={r.id} value={r.id}>{r.code ? r.code+' - ' : ''}{r.name}</option>)}</Select></div>
        <div><Label>Invoice</Label><Select value={form.invoiceId} onChange={e=>{
          const inv = lookups.invoices.find(x=>x.id===e.target.value);
          setForm({...form, invoiceId:e.target.value, retailerId: inv?.retailerId || form.retailerId, warehouseId: inv?.warehouseId || form.warehouseId});
        }}><option value="">Select invoice</option>{filteredInvoices.map(i=><option key={i.id} value={i.id}>{i.invoiceNo} - {i.retailerName}</option>)}</Select></div>
        <div><Label>Branch</Label><Select value={form.branchId} onChange={e=>setForm({...form, branchId:e.target.value})}><option value="">Select branch</option>{lookups.branches.map(b=><option key={b.id} value={b.id}>{b.code ? b.code+' - ' : ''}{b.name}</option>)}</Select></div>
        <div><Label>Warehouse</Label><Select value={form.warehouseId} onChange={e=>setForm({...form, warehouseId:e.target.value})}><option value="">Select warehouse</option>{lookups.warehouses.map(w=><option key={w.id} value={w.id}>{w.code ? w.code+' - ' : ''}{w.name}</option>)}</Select></div>
        <div><Label>Return date</Label><Input type="date" value={form.returnDate} onChange={e=>setForm({...form, returnDate:e.target.value})} /></div>
        <div><Label>Return type</Label><Select value={form.returnType} onChange={e=>setForm({...form, returnType:e.target.value})}><option value="good">Good</option><option value="damaged">Damaged</option><option value="expired">Expired</option></Select></div>
        <div className="sm:col-span-2 lg:col-span-3"><Label>Notes</Label><Input value={form.notes} onChange={e=>setForm({...form, notes:e.target.value})} /></div>
      </CardContent></Card>
      <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle>Lines</CardTitle><Button type="button" variant="outline" size="sm" onClick={()=>setLines([...lines,{productId:'',qty:1,unitPrice:0,taxAmount:0,condition:form.returnType}])}><Plus className="h-3.5 w-3.5" />Add line</Button></CardHeader><CardContent>
        <Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-center">Qty</TableHead><TableHead className="text-end">Unit price</TableHead><TableHead className="text-end">Tax</TableHead><TableHead>Condition</TableHead><TableHead className="text-end">Line total</TableHead><TableHead/></TableRow></TableHeader>
        <TableBody>{lines.map((line,idx)=>(<TableRow key={idx}>
          <TableCell><Select value={line.productId} onChange={e=>{const p=lookups.products.find(x=>x.id===e.target.value); const next=[...lines]; next[idx]={...next[idx], productId:e.target.value, unitPrice:p?.tradePrice??next[idx].unitPrice}; setLines(next);}}><option value="">Select product</option>{lookups.products.map(p=><option key={p.id} value={p.id}>{p.code ? p.code+' - ' : ''}{p.name}</option>)}</Select></TableCell>
          <TableCell><Input type="number" step="0.0001" value={line.qty} onChange={e=>{const n=[...lines]; n[idx].qty=Number(e.target.value); setLines(n);}} /></TableCell>
          <TableCell><Input type="number" step="0.0001" value={line.unitPrice} onChange={e=>{const n=[...lines]; n[idx].unitPrice=Number(e.target.value); setLines(n);}} /></TableCell>
          <TableCell><Input type="number" step="0.0001" value={line.taxAmount} onChange={e=>{const n=[...lines]; n[idx].taxAmount=Number(e.target.value); setLines(n);}} /></TableCell>
          <TableCell><Select value={line.condition} onChange={e=>{const n=[...lines]; n[idx].condition=e.target.value; setLines(n);}}><option value="good">Good</option><option value="damaged">Damaged</option><option value="expired">Expired</option></Select></TableCell>
          <TableCell className="text-end font-mono text-xs">{formatMoney((Number(line.qty)||0)*(Number(line.unitPrice)||0)+(Number(line.taxAmount)||0))}</TableCell>
          <TableCell><Button type="button" variant="destructive" size="sm" onClick={()=>lines.length>1 && setLines(lines.filter((_,i)=>i!==idx))}><Trash2 className="h-3.5 w-3.5"/></Button></TableCell>
        </TableRow>))}</TableBody></Table>
        <div className="mt-4 flex justify-end text-sm font-semibold">Total: {formatMoney(total)}</div>
      </CardContent></Card>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Create return'}</Button></div>
    </form>
  );
}
