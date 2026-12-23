"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@dms/ui';
export function PostAdjustmentButton({ id }: { id: string }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  return <Button disabled={loading} onClick={async ()=>{ setLoading(true); try { const res = await fetch(`/api/inventory/adjustments/${id}/post`, {method:'POST', credentials:'same-origin'}); const body = await res.json().catch(()=>null); if(!res.ok) throw new Error(body?.error?.message ?? 'Failed to post adjustment'); toast.success('Adjustment posted'); router.refresh(); } catch(e:any){ toast.error(e.message);} finally{ setLoading(false);} }}>{loading?'Posting...':'Post adjustment'}</Button>;
}
