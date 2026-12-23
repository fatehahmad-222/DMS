"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@dms/ui';
export function ClaimActions({id,status}:{id:string;status:string}){
  const [loading,setLoading]=useState(''); const router=useRouter();
  const act=async(next:string)=>{ setLoading(next); try{ const res=await fetch(`/api/finance/claims/${id}/status`,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({status:next})}); const body=await res.json().catch(()=>null); if(!res.ok) throw new Error(body?.error?.message??'Failed'); toast.success(`Claim ${next}`); router.refresh(); } catch(e:any){ toast.error(e.message);} finally{ setLoading(''); } };
  if(status==='settled'||status==='rejected'||status==='cancelled') return null;
  return (<div className="flex flex-wrap gap-2">
    {status==='draft' ? <Button disabled={!!loading} onClick={()=>act('submitted')}>{loading==='submitted'?'...':'Submit'}</Button> : null}
    {(status==='draft'||status==='submitted') ? <Button disabled={!!loading} variant="outline" onClick={()=>act('approved')}>{loading==='approved'?'...':'Approve'}</Button> : null}
    {status!=='settled' ? <Button disabled={!!loading} variant="outline" onClick={()=>act('settled')}>{loading==='settled'?'...':'Mark settled'}</Button> : null}
    <Button disabled={!!loading} variant="destructive" onClick={()=>act('rejected')}>{loading==='rejected'?'...':'Reject'}</Button>
  </div>);
}
