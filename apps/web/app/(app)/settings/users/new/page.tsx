"use client";
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from '@dms/ui';
import { apiFetch } from '@/lib/api';
type Role={id:string;name:string;code:string};
export default function NewUserPage(){
  const router=useRouter(); const [roles,setRoles]=useState<Role[]>([]); const [saving,setSaving]=useState(false);
  const [form,setForm]=useState({fullName:'',email:'',phone:'',password:'',status:'active',roleIds:[] as string[]});
  useEffect(()=>{ fetch('/api/settings/roles',{credentials:'same-origin'}).then(r=>r.json()).then(b=>setRoles(b.data??[])); },[]);
  const toggle=(id:string)=>setForm(f=>({...f,roleIds:f.roleIds.includes(id)?f.roleIds.filter(x=>x!==id):[...f.roleIds,id]}));
  const submit=async(e:React.FormEvent)=>{e.preventDefault(); setSaving(true); try{ await apiFetch('/api/settings/users',{method:'POST',body:JSON.stringify({...form, phone:form.phone||null, password:form.password||null})}); toast.success('User created'); router.push('/settings/users'); router.refresh(); } catch(e:any){ toast.error(e.message??'Failed'); } finally{ setSaving(false);} };
  return (<form onSubmit={submit} className="space-y-6"><div><h2 className="text-2xl font-semibold tracking-tight">Add user</h2><p className="text-sm text-muted-foreground">Create a user and assign roles.</p></div>
    <Card><CardHeader><CardTitle>User details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
      <div><Label>Full name</Label><Input value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})} required/></div>
      <div><Label>Email</Label><Input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} required/></div>
      <div><Label>Phone</Label><Input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></div>
      <div><Label>Temporary password</Label><Input type="password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Min 6 chars (optional)"/></div>
      <div className="sm:col-span-2"><Label>Roles</Label><div className="mt-2 grid gap-2 sm:grid-cols-2">{roles.map(r=>(<label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.roleIds.includes(r.id)} onChange={()=>toggle(r.id)}/>{r.name} <span className="text-muted-foreground">({r.code})</span></label>))}{roles.length===0?<p className="text-sm text-muted-foreground">No roles found.</p>:null}</div></div>
    </CardContent></Card>
    <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving?'Saving...':'Create user'}</Button></div>
  </form>);
}
