"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@dms/ui';
import { apiFetch } from '@/lib/api';
type Opt={id:string;name:string;code?:string};
export default function NewClaimPage(){
  const router=useRouter(); const [companies,setCompanies]=useState<Opt[]>([]); const [saving,setSaving]=useState(false);
  const [form,setForm]=useState({companyId:'',claimDate:new Date().toISOString().slice(0,10),claimType:'scheme',deadlineDate:'',subtotal:0,notes:''});
  useEffect(()=>{ fetch('/api/masters/companies?pageSize=200',{credentials:'same-origin'}).then(r=>r.json()).then(b=>setCompanies(b.data??[])); },[]);
  const submit=async(e:React.FormEvent)=>{e.preventDefault(); setSaving(true); try{ const res=await apiFetch<{id:string}>('/api/finance/claims',{method:'POST',body:JSON.stringify({...form, companyId:form.companyId||null, deadlineDate:form.deadlineDate||null})}); toast.success('Claim created'); router.push(`/finance/claims/${res.id}`);} catch(e:any){ toast.error(e.message??'Failed'); } finally{ setSaving(false);} };
  return (<form onSubmit={submit} className="space-y-6"><div><h2 className="text-2xl font-semibold tracking-tight">New claim</h2><p className="text-sm text-muted-foreground">Create a company claim (draft).</p></div>
    <Card><CardHeader><CardTitle>Claim details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><Label>Company</Label><Select value={form.companyId} onChange={e=>setForm({...form,companyId:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.code?c.code+' - ':''}{c.name}</option>)}</Select></div>
      <div><Label>Claim date</Label><Input type="date" value={form.claimDate} onChange={e=>setForm({...form,claimDate:e.target.value})}/></div>
      <div><Label>Type</Label><Select value={form.claimType} onChange={e=>setForm({...form,claimType:e.target.value})}><option value="scheme">Scheme</option><option value="shortage">Shortage</option><option value="return">Return</option><option value="expiry">Expiry</option><option value="damage">Damage</option><option value="other">Other</option></Select></div>
      <div><Label>Deadline</Label><Input type="date" value={form.deadlineDate} onChange={e=>setForm({...form,deadlineDate:e.target.value})}/></div>
      <div><Label>Amount</Label><Input type="number" step="0.01" value={form.subtotal} onChange={e=>setForm({...form,subtotal:Number(e.target.value)})}/></div>
      <div className="sm:col-span-2 lg:col-span-3"><Label>Notes</Label><Input value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving?'Saving...':'Create claim'}</Button></div>
  </form>);
}
