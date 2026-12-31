"use client";
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@dms/ui';
import { Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { CategoryPicker, type CategoryOption } from '@/components/category-picker';

export default function EditProductPage(){
  const params=useParams<{id:string}>(); const router=useRouter();
  const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false); const [form,setForm]=useState<any>(null);
  const [categories,setCategories]=useState<CategoryOption[]>([]);
  useEffect(()=>{(async()=>{ try{
    const [res,lookupRes]=await Promise.all([
      fetch(`/api/masters/products/${params.id}`,{credentials:'same-origin',cache:'no-store'}),
      fetch('/api/masters/products/lookups',{credentials:'same-origin',cache:'no-store'}),
    ]);
    const body=await res.json(); if(!res.ok) throw new Error(body?.error?.message);
    const lookupBody=await lookupRes.json();
    setCategories(lookupBody?.data?.categories ?? []);
    setForm(body.data);
  } catch(e:any){ toast.error(e.message??'Failed to load product'); } finally{ setLoading(false);} })();},[params.id]);
  if(loading) return <div className="py-20 text-center">Loading...</div>;
  if(!form) return <div className="py-20 text-center text-sm text-muted-foreground">Product not found.</div>;
  const submit=async(e:React.FormEvent)=>{e.preventDefault(); setSaving(true); try{
    await apiFetch(`/api/masters/products/${params.id}`,{method:'PATCH', body:JSON.stringify({
      code:form.code,
      name:form.name,
      barcode:form.barcode??'',
      tradePrice:Number(form.tradePrice??0),
      categoryId:form.categoryId||null,
      status:form.status,
    })});
    toast.success('Product updated'); router.push('/inventory/products'); router.refresh();
  } catch(e:any){ toast.error(e.message??'Failed to save'); } finally{ setSaving(false);} };
  return (<form onSubmit={submit} className="space-y-6">
    <div><h2 className="text-2xl font-semibold tracking-tight">Edit product</h2><p className="text-sm text-muted-foreground">{form.companyName ? form.companyName+' · ' : ''}{form.categoryName||''}</p></div>
    <Card><CardHeader><CardTitle>Product details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><Label>Serial no</Label><Input value={form.code??''} onChange={e=>setForm({...form,code:e.target.value})}/></div>
      <div className="lg:col-span-2"><Label>Name</Label><Input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
      <div><Label>Barcode</Label><Input value={form.barcode??''} onChange={e=>setForm({...form,barcode:e.target.value})}/></div>
      <CategoryPicker
        categories={categories}
        value={form.categoryId??''}
        onChange={(id)=>setForm({...form,categoryId:id})}
      />
      <div><Label>Trade price</Label><Input type="number" step="0.0001" value={form.tradePrice??0} onChange={e=>setForm({...form,tradePrice:Number(e.target.value)})}/></div>
      <div><Label>Status</Label><Select value={form.status??'active'} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="discontinued">Discontinued</option></Select></div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}><Save className="h-3.5 w-3.5"/>{saving?'Saving...':'Save changes'}</Button></div>
  </form>);
}
