"use client";

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Button,
  Input,
  Label,
  Select,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@dms/ui';
import { Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface LookupItem {
  id: string;
  name: string;
  code: string;
}

interface LookupData {
  retailers: LookupItem[];
  branches: LookupItem[];
  staff: LookupItem[];
}

const formSchema = z.object({
  retailerId: z.string().min(1, 'Select a customer'),
  branchId: z.string().min(1, 'Select a branch'),
  salesmanStaffId: z.string().optional().nullable(),
  receiptDate: z.coerce.date(),
  amount: z.coerce.number().positive('Amount must be > 0'),
  paymentMethod: z.enum(['cash', 'cheque', 'bank', 'wallet']),
  referenceNo: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

type FormValues = z.infer<typeof formSchema>;

async function fetchApi<T>(path: string): Promise<T | null> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return (body as { data?: T }).data ?? null;
}

export default function NewCollectionPage() {
  const [lookup, setLookup] = useState<LookupData>({
    retailers: [],
    branches: [],
    staff: [],
  });
  const [loading, setLoading] = useState(true);
  const [showMore, setShowMore] = useState(false);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      retailerId: '',
      branchId: '',
      salesmanStaffId: '',
      receiptDate: new Date().toISOString().slice(0, 10) as any,
      amount: 0,
      paymentMethod: 'cash',
      referenceNo: '',
      notes: '',
    },
  });

  useEffect(() => {
    (async () => {
      try {
        const [r, b, s] = await Promise.all([
          fetchApi<LookupItem[]>(`/api/masters/retailers?pageSize=200`),
          fetchApi<LookupItem[]>(`/api/masters/branches?pageSize=50`),
          fetchApi<LookupItem[]>(`/api/masters/staff?pageSize=100`),
        ]);
        setLookup({
          retailers: r ?? [],
          branches: b ?? [],
          staff: s ?? [],
        });
        if ((b ?? []).length === 1) setValue('branchId', b![0]!.id);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const onSubmit = async (values: any) => {
    try {
      const payload = {
        ...values,
        salesmanStaffId: values.salesmanStaffId || null,
        referenceNo: values.referenceNo?.trim() || null,
        notes: values.notes?.trim() || null,
      };
      await apiFetch('/api/sales/collections', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast.success('Payment recorded');
      router.push('/sales/collections');
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to record payment');
    }
  };

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  return (
    <form
      onSubmit={handleSubmit(onSubmit as any, () => setShowMore(true))}
      className="space-y-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Receive money</h2>
          <p className="text-sm text-muted-foreground">Record money received from a customer.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="retailerId">Customer</Label>
            <Select {...(register('retailerId') as any)} id="retailerId">
              <option value="" key="placeholder">
                Select customer
              </option>
              {lookup.retailers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </Select>
            {errors.retailerId && (
              <p className="text-xs text-destructive">{errors.retailerId.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="amount">Amount received</Label>
            <Input
              id="amount"
              type="number"
              step="0.0001"
              {...(register('amount', { valueAsNumber: true }) as any)}
            />
            {errors.amount && (
              <p className="text-xs text-destructive">{errors.amount.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="receiptDate">Date</Label>
            <Input id="receiptDate" type="date" {...(register('receiptDate') as any)} />
          </div>
          <div>
            <Label htmlFor="paymentMethod">How was it paid?</Label>
            <Select defaultValue="cash" {...(register('paymentMethod') as any)}>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="bank">Bank transfer</option>
              <option value="wallet">Wallet</option>
            </Select>
          </div>
          <details
            className="col-span-full"
            open={showMore}
            onToggle={(event) => setShowMore(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              More options
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="branchId">Branch</Label>
                <Select {...(register('branchId') as any)} id="branchId">
                  <option value="" key="placeholder">
                    Select branch
                  </option>
                  {lookup.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </Select>
                {errors.branchId && (
                  <p className="text-xs text-destructive">{errors.branchId.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="referenceNo">Reference (optional)</Label>
                <Input id="referenceNo" {...(register('referenceNo') as any)} />
              </div>
              <div>
                <Label htmlFor="notes">Notes (optional)</Label>
                <Input id="notes" {...(register('notes') as any)} />
              </div>
            </div>
          </details>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} variant="default">
          {isSubmitting ? <Save className="h-3.5 w-3.5" /> : null}
          {isSubmitting ? 'Saving…' : 'Save payment'}
        </Button>
      </div>
    </form>
  );
}

