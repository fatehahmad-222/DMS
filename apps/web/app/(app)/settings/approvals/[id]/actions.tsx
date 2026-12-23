"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@dms/ui';
export function ApprovalActions({id}:{id:string}){
  const [loading,setLoading]=useState(''); const router=useRouter();
  const act=async(action:'approve'|'reject')=>{ setLoading(action); try{ const res=await fetch(`/api/settings/approvals/${id}/action`,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action})}); const body=await res.json().catch(()=>null); if(!res.ok) throw new Error(body?.error?.message??'Failed'); toast.success(`Request ${action}d`); router.refresh(); } catch(e:any){ toast.error(e.message);} finally{ setLoading(''); } };
  return <div className="flex gap-2"><Button disabled={!!loading} onClick={()=>act('approve')}>{loading==='approve'?'...':'Approve'}</Button><Button disabled={!!loading} variant="destructive" onClick={()=>act('reject')}>{loading==='reject'?'...':'Reject'}</Button></div>;
}
