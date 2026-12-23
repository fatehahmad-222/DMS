"use client";
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@dms/ui';
import { Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@dms/shared';

export default function EditRetailerPage(){
  const params=useParams<{id:string}>(); const router=useRouter();
  const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false);
  const [form,setForm]=useState<any>(null);
  useEffect(()=>{(async()=>{ try{ const res=await fetch(`/api/masters/retailers/${params.id}`,{credentials:'same-origin',cache:'no-store'}); const body=await res.json(); if(!res.ok) throw new Error(body?.error?.message); setForm(body.data);} catch(e:any){ toast.error(e.message??'Failed to load retailer'); } finally{ setLoading(false);} })();},[params.id]);
  if(loading) return <div className="py-20 text-center">Loading...</div>;
  if(!form) return <div className="py-20 text-center text-sm text-muted-foreground">Retailer not found.</div>;
  const submit=async(e:React.FormEvent)=>{e.preventDefault(); setSaving(true); try{ await apiFetch(`/api/masters/retailers/${params.id}`,{method:'PATCH', body:JSON.stringify(form)}); toast.success('Retailer updated'); router.push('/masters/retailers'); router.refresh(); } catch(e:any){ toast.error(e.message??'Failed to save'); } finally{ setSaving(false);} };
  return (<form onSubmit={submit} className="space-y-6">
    <div className="flex items-end justify-between gap-4"><div><h2 className="text-2xl font-semibold tracking-tight">Edit retailer</h2><p className="text-sm text-muted-foreground">Code: <span className="font-mono">{form.code}</span> ? Balance: {formatMoney(form.balance||0)}</p></div></div>
    <Card><CardHeader><CardTitle>Retailer details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><Label>Code</Label><Input value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/></div>
      <div className="col-span-full lg:col-span-2"><Label>Name</Label><Input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
      <div><Label>Owner name</Label><Input value={form.ownerName??''} onChange={e=>setForm({...form,ownerName:e.target.value})}/></div>
      <div><Label>Phone</Label><Input value={form.phone??''} onChange={e=>setForm({...form,phone:e.target.value})}/></div>
      <div><Label>Email</Label><Input type="email" value={form.email??''} onChange={e=>setForm({...form,email:e.target.value})}/></div>
      <div><Label>Outlet class</Label><Select value={form.outletClass??'C'} onChange={e=>setForm({...form,outletClass:e.target.value})}><option value="A">A</option><option value="B">B</option><option value="C">C</option></Select></div>
      <div><Label>Credit limit</Label><Input type="number" step="0.0001" value={form.creditLimit??0} onChange={e=>setForm({...form,creditLimit:Number(e.target.value)})}/></div>
      <div><Label>Credit days</Label><Input type="number" step="1" value={form.creditDays??0} onChange={e=>setForm({...form,creditDays:Number(e.target.value)})}/></div>
      <div><Label>Status</Label><Select value={form.status??'active'} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="pending">Pending</option><option value="blocked">Blocked</option></Select></div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}><Save className="h-3.5 w-3.5"/>{saving?'Saving...':'Save changes'}</Button></div>
  </form>);
}
