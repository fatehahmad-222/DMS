"use client";
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@dms/ui';
import { apiFetch } from '@/lib/api';
type Role={id:string;name:string;code:string};
export default function EditUserPage(){
  const params=useParams<{id:string}>(); const router=useRouter();
  const [roles,setRoles]=useState<Role[]>([]); const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false);
  const [form,setForm]=useState<any>(null);
  useEffect(()=>{(async()=>{ try{ const [u,r]=await Promise.all([fetch(`/api/settings/users/${params.id}`,{credentials:'same-origin'}).then(x=>x.json()), fetch('/api/settings/roles',{credentials:'same-origin'}).then(x=>x.json())]); if(u.error) throw new Error(u.error.message); setForm({...u.data,password:''}); setRoles(r.data??[]);} catch(e:any){ toast.error(e.message??'Failed'); } finally{ setLoading(false);} })();},[params.id]);
  if(loading) return <div className="py-20 text-center">Loading...</div>;
  if(!form) return <div className="py-20 text-center text-sm text-muted-foreground">User not found.</div>;
  const toggle=(id:string)=>setForm((f:any)=>({...f,roleIds:f.roleIds.includes(id)?f.roleIds.filter((x:string)=>x!==id):[...f.roleIds,id]}));
  const submit=async(e:React.FormEvent)=>{e.preventDefault(); setSaving(true); try{ const payload={fullName:form.fullName,phone:form.phone||null,status:form.status,roleIds:form.roleIds, ...(form.password?{password:form.password}:{})}; await apiFetch(`/api/settings/users/${params.id}`,{method:'PATCH',body:JSON.stringify(payload)}); toast.success('User updated'); router.push('/settings/users'); router.refresh(); } catch(e:any){ toast.error(e.message??'Failed'); } finally{ setSaving(false);} };
  return (<form onSubmit={submit} className="space-y-6"><div><h2 className="text-2xl font-semibold tracking-tight">Edit user</h2><p className="text-sm text-muted-foreground">{form.email}</p></div>
    <Card><CardHeader><CardTitle>User details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
      <div><Label>Full name</Label><Input value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})}/></div>
      <div><Label>Phone</Label><Input value={form.phone??''} onChange={e=>setForm({...form,phone:e.target.value})}/></div>
      <div><Label>Status</Label><Select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option></Select></div>
      <div><Label>New password (optional)</Label><Input type="password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Leave blank to keep"/></div>
      <div className="sm:col-span-2"><Label>Roles</Label><div className="mt-2 grid gap-2 sm:grid-cols-2">{roles.map(r=>(<label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.roleIds.includes(r.id)} onChange={()=>toggle(r.id)}/>{r.name} <span className="text-muted-foreground">({r.code})</span></label>))}</div></div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving?'Saving...':'Save changes'}</Button></div>
  </form>);
}
