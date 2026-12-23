"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dms/ui';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@dms/shared';

type Opt={id:string;name:string;code?:string};
type Product=Opt&{tradePrice:number};
export default function NewAdjustmentPage(){
  const router=useRouter();
  const [loading,setLoading]=useState(true);
  const [lookups,setLookups]=useState<{products:Product[];branches:Opt[];warehouses:Opt[]}>({products:[],branches:[],warehouses:[]});
  const [form,setForm]=useState({branchId:'',warehouseId:'',adjustmentDate:new Date().toISOString().slice(0,10),adjustmentType:'adjustment',notes:''});
  const [lines,setLines]=useState([{productId:'',qtyDelta:-1,unitCost:0}]);
  const [saving,setSaving]=useState(false);
  useEffect(()=>{(async()=>{
    try{
      const [p,b,w]=await Promise.all([
        fetch('/api/masters/products?pageSize=200',{credentials:'same-origin'}).then(r=>r.json()),
        fetch('/api/masters/branches?pageSize=50',{credentials:'same-origin'}).then(r=>r.json()),
        fetch('/api/masters/warehouses?pageSize=50',{credentials:'same-origin'}).then(r=>r.json()),
      ]);
      setLookups({products:(p.data??[]).map((x:any)=>({id:x.id,name:x.name,code:x.code,tradePrice:Number(x.tradePrice??0)})),branches:b.data??[],warehouses:w.data??[]});
    } finally { setLoading(false); }
  })();},[]);
  const total=lines.reduce((s,l)=>s+Math.abs(Number(l.qtyDelta)||0)*(Number(l.unitCost)||0),0);
  const submit=async(e:React.FormEvent)=>{e.preventDefault();
    if(!form.branchId||!form.warehouseId){toast.error('Select branch and warehouse');return;}
    if(lines.some(l=>!l.productId||Number(l.qtyDelta)===0)){toast.error('Complete all lines (qty delta cannot be 0)');return;}
    setSaving(true);
    try{
      const res=await apiFetch<{id:string}>('/api/inventory/adjustments',{method:'POST',body:JSON.stringify({...form,lines:lines.map(l=>({productId:l.productId,qtyDelta:Number(l.qtyDelta),unitCost:Number(l.unitCost)||0}))})});
      toast.success('Adjustment created'); router.push(`/inventory/adjustments/${res.id}`);
    }catch(err:any){toast.error(err?.message??'Failed to create adjustment');}finally{setSaving(false);} };
  if(loading) return <div className="py-20 text-center">Loading...</div>;
  return (<form onSubmit={submit} className="space-y-6">
    <div><h2 className="text-2xl font-semibold tracking-tight">New adjustment</h2><p className="text-sm text-muted-foreground">Record stock adjustment/damage/expiry (draft, then post).</p></div>
    <Card><CardHeader><CardTitle>Adjustment details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><Label>Branch</Label><Select value={form.branchId} onChange={e=>setForm({...form,branchId:e.target.value})}><option value="">Select branch</option>{lookups.branches.map(b=><option key={b.id} value={b.id}>{b.code?b.code+' - ':''}{b.name}</option>)}</Select></div>
      <div><Label>Warehouse</Label><Select value={form.warehouseId} onChange={e=>setForm({...form,warehouseId:e.target.value})}><option value="">Select warehouse</option>{lookups.warehouses.map(w=><option key={w.id} value={w.id}>{w.code?w.code+' - ':''}{w.name}</option>)}</Select></div>
      <div><Label>Date</Label><Input type="date" value={form.adjustmentDate} onChange={e=>setForm({...form,adjustmentDate:e.target.value})}/></div>
      <div><Label>Type</Label><Select value={form.adjustmentType} onChange={e=>setForm({...form,adjustmentType:e.target.value})}><option value="adjustment">Adjustment</option><option value="damage">Damage</option><option value="expiry">Expiry</option><option value="opening">Opening</option></Select></div>
      <div className="sm:col-span-2"><Label>Notes</Label><Input value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
    </CardContent></Card>
    <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle>Lines</CardTitle><Button type="button" variant="outline" size="sm" onClick={()=>setLines([...lines,{productId:'',qtyDelta:-1,unitCost:0}])}><Plus className="h-3.5 w-3.5"/>Add line</Button></CardHeader><CardContent>
      <Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-end">Qty delta (+/-)</TableHead><TableHead className="text-end">Unit cost</TableHead><TableHead className="text-end">Value</TableHead><TableHead/></TableRow></TableHeader>
      <TableBody>{lines.map((line,idx)=>(<TableRow key={idx}>
        <TableCell><Select value={line.productId} onChange={e=>{const p=lookups.products.find(x=>x.id===e.target.value); const n=[...lines]; n[idx]={...n[idx],productId:e.target.value,unitCost:p?.tradePrice??n[idx].unitCost}; setLines(n);}}><option value="">Select product</option>{lookups.products.map(p=><option key={p.id} value={p.id}>{p.code?p.code+' - ':''}{p.name}</option>)}</Select></TableCell>
        <TableCell><Input type="number" step="0.0001" value={line.qtyDelta} onChange={e=>{const n=[...lines]; n[idx].qtyDelta=Number(e.target.value); setLines(n);}}/></TableCell>
        <TableCell><Input type="number" step="0.0001" value={line.unitCost} onChange={e=>{const n=[...lines]; n[idx].unitCost=Number(e.target.value); setLines(n);}}/></TableCell>
        <TableCell className="text-end font-mono text-xs">{formatMoney(Math.abs(Number(line.qtyDelta)||0)*(Number(line.unitCost)||0))}</TableCell>
        <TableCell><Button type="button" variant="destructive" size="sm" onClick={()=>lines.length>1&&setLines(lines.filter((_,i)=>i!==idx))}><Trash2 className="h-3.5 w-3.5"/></Button></TableCell>
      </TableRow>))}</TableBody></Table>
      <div className="mt-4 flex justify-end text-sm font-semibold">Total value: {formatMoney(total)}</div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving?'Saving...':'Create adjustment'}</Button></div>
  </form>);
}
