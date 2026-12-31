"use client";

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@dms/ui';
import { Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { CategoryPicker } from '@/components/category-picker';

interface LookupItem {
  id: string;
  code: string;
  name: string;
}

interface TaxGroupItem extends LookupItem {
  rate: number;
}

interface LookupData {
  companies: LookupItem[];
  categories: LookupItem[];
  taxGroups: TaxGroupItem[];
}

export default function EditProductPage(){
  const params=useParams<{id:string}>(); const router=useRouter();
  const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false); const [form,setForm]=useState<any>(null);

  const [lookup,setLookup]=useState<LookupData>({ companies: [], categories: [], taxGroups: [] });
  useEffect(()=>{(async()=>{ try{
    const [res,lookupRes]=await Promise.all([
      fetch(`/api/masters/products/${params.id}`,{credentials:'same-origin',cache:'no-store'}),
      fetch('/api/masters/products/lookups',{credentials:'same-origin',cache:'no-store'}),
    ]);
    const body=await res.json(); if(!res.ok) throw new Error(body?.error?.message);
    const lookupBody=await lookupRes.json();
    setLookup(lookupBody?.data ?? { companies: [], categories: [], taxGroups: [] });
    setForm(body.data);
  } catch(e:any){ toast.error(e.message??'Failed to load product'); } finally{ setLoading(false);} })();},[params.id]);
  if(loading) return <div className="py-20 text-center">Loading...</div>;
  if(!form) return <div className="py-20 text-center text-sm text-muted-foreground">Product not found.</div>;
  const submit=async(e:React.FormEvent)=>{e.preventDefault(); setSaving(true); try{
    await apiFetch(`/api/masters/products/${params.id}`,{method:'PATCH', body:JSON.stringify({
      code:form.code,
      name:form.name,
      barcode:form.barcode??'',
      companyId:form.companyId||null,
      categoryId:form.categoryId||null,
      taxGroupId:form.taxGroupId||null,
      baseUom:form.baseUom??'PCS',
      packSize:form.packSize??1,
      purchasePrice:Number(form.purchasePrice??0),
      tradePrice:Number(form.tradePrice??0),
      trackBatch:form.trackBatch??false,
      trackExpiry:form.trackExpiry??false,
      shelfLifeDays:form.shelfLifeDays||null,
      minStock:Number(form.minStock??0),
      status:form.status,
    })}); toast.success('Product updated'); router.push('/inventory/products'); router.refresh();
  } catch(e:any){ toast.error(e.message??'Failed to save'); } finally{ setSaving(false);} };
  return (<form onSubmit={submit} className="space-y-6">
    <div><h2 className="text-2xl font-semibold tracking-tight">Edit product</h2><p className="text-sm text-muted-foreground">{form.companyName ? form.companyName+' · ' : ''}{form.categoryName||''}</p></div>
    <Card><CardHeader><CardTitle>Product details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><Label>Serial no</Label><Input value={form.code??''} onChange={e=>setForm({...form,code:e.target.value})}/></div>
      <div className="lg:col-span-2"><Label>Name</Label><Input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
      <div><Label>Barcode</Label><Input value={form.barcode??''} onChange={e=>setForm({...form,barcode:e.target.value})}/></div>
      <div><Label>Company</Label><Select value={form.companyId||''} onChange={e=>setForm({...form,companyId:e.target.value})}>
        <option value="">Select company</option>
        {lookup.companies.map((company) => (
          <option key={company.id} value={company.id}>{company.code} — {company.name}</option>
        ))}
      </Select></div>
      <CategoryPicker
        categories={lookup.categories}
        value={form.categoryId??''}
        onChange={(id)=>setForm({...form,categoryId:id})}
      />
      <div><Label>Tax group</Label><Select value={form.taxGroupId||''} onChange={e=>setForm({...form,taxGroupId:e.target.value})}>
        <option value="">Select tax group</option>
        {lookup.taxGroups.map((group) => (
          <option key={group.id} value={group.id}>{group.code} — {group.name} ({group.rate}%)</option>
        ))}
      </Select></div>
      <div><Label>Status</Label><Select value={form.status??'active'} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="discontinued">Discontinued</option></Select></div>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Units and pricing</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><Label>Unit (e.g. box, packet)</Label><Input value={form.baseUom??'PCS'} onChange={e=>setForm({...form,baseUom:e.target.value})}/></div>
      <div><Label>Pack size</Label><Input type="number" step="1" value={form.packSize??1} onChange={e=>setForm({...form,packSize:Number(e.target.value)})}/></div>
      <div><Label>Buying price</Label><Input type="number" step="0.01" value={form.purchasePrice??0} onChange={e=>setForm({...form,purchasePrice:Number(e.target.value)})}/></div>
      <div><Label>Selling price</Label><Input type="number" step="0.01" value={form.tradePrice??0} onChange={e=>setForm({...form,tradePrice:Number(e.target.value)})}/></div>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Tracking and stock</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="flex items-center gap-2 pt-6"><input type="checkbox" checked={form.trackBatch??false} onChange={e=>setForm({...form,trackBatch:e.target.checked})} className="h-4 w-4" /><Label>Track batch</Label></div>
      <div className="flex items-center gap-2 pt-6"><input type="checkbox" checked={form.trackExpiry??false} onChange={e=>setForm({...form,trackExpiry:e.target.checked})} className="h-4 w-4" /><Label>Track expiry</Label></div>
      <div><Label>Shelf life (days)</Label><Input type="number" step="1" value={form.shelfLifeDays??''} onChange={e=>setForm({...form,shelfLifeDays:e.target.value===''?null:Number(e.target.value)})}/></div>
      <div><Label>Min stock</Label><Input type="number" step="1" value={form.minStock??0} onChange={e=>setForm({...form,minStock:Number(e.target.value)})}/></div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}><Save className="h-3.5 w-3.5"/>{saving?'Saving...':'Save changes'}</Button></div>
  </form>);
}