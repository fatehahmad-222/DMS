"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, Save } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@dms/ui';
import { apiFetch } from '@/lib/api';

interface CollectionDetail {
  id: string;
  receiptNo: string;
  receiptDate: string;
  paymentMethod: string;
  amount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  referenceNo: string;
  notes: string;
  status: string;
  retailerName: string;
}

export default function EditCollectionPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params?.id;
  const [detail, setDetail] = useState<CollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    receiptDate: '',
    paymentMethod: 'cash',
    amount: '',
    referenceNo: '',
    notes: '',
  });

  useEffect(() => {
    if (!id) return;
    let active = true;
    apiFetch<CollectionDetail>(`/api/sales/collections/${id}`)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setForm({
          receiptDate: String(data.receiptDate).slice(0, 10),
          paymentMethod: data.paymentMethod ?? 'cash',
          amount: String(data.amount ?? 0),
          referenceNo: data.referenceNo ?? '',
          notes: data.notes ?? '',
        });
      })
      .catch((e: any) => {
        if (active) toast.error(e?.message ?? 'Could not load receipt');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const amountLocked = Number(detail?.allocatedAmount ?? 0) > 0.0001;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id) return;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Amount must be greater than zero');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/sales/collections/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          receiptDate: form.receiptDate,
          paymentMethod: form.paymentMethod,
          amount: amountLocked ? undefined : amount,
          referenceNo: form.referenceNo || null,
          notes: form.notes || null,
        }),
      });
      toast.success('Payment saved');
      router.push(`/sales/collections/${id}`);
      router.refresh();
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to save payment');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-sm text-muted-foreground">Loading…</div>;
  if (!detail) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-sm text-destructive">Receipt not found.</p>
        <Button asChild variant="outline"><Link href="/sales/collections">Back to receive money</Link></Button>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
          <Link href={`/sales/collections/${detail.id}`}>
            <ArrowLeft className="h-4 w-4" />
            Receipt details
          </Link>
        </Button>
        <h2 className="text-2xl font-semibold tracking-tight">Edit {detail.receiptNo}</h2>
        <p className="text-sm text-muted-foreground">{detail.retailerName}</p>
      </div>

      <Card>
        <CardHeader><CardTitle>Payment details</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>Date</Label>
            <Input type="date" value={form.receiptDate} onChange={(e) => setForm({ ...form, receiptDate: e.target.value })} />
          </div>
          <div>
            <Label>Method</Label>
            <Select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="bank">Bank</option>
              <option value="wallet">Wallet</option>
            </Select>
          </div>
          <div>
            <Label>Amount</Label>
            <Input
              type="number"
              step="0.0001"
              value={form.amount}
              disabled={amountLocked}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
            {amountLocked ? <p className="text-xs text-muted-foreground">Locked because this amount is already allocated to invoices.</p> : null}
          </div>
          <div>
            <Label>Reference</Label>
            <Input value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} placeholder="Optional" />
          </div>
          <div className="sm:col-span-2">
            <Label>Notes</Label>
            <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional" />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? <Save className="h-3.5 w-3.5" /> : null}
          {saving ? 'Saving…' : 'Save payment'}
        </Button>
      </div>
    </form>
  );
}
