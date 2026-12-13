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
import { formatMoney } from '@dms/shared';

interface LookupItem {
  id: string;
  name: string;
  code: string;
}

interface LookupData {
  retailers: LookupItem[];
  branches: LookupItem[];
  routes: LookupItem[];
  staff: LookupItem[];
}

const formSchema = z.object({
  retailerId: z.string().min(1, 'Select a retailer'),
  branchId: z.string().min(1, 'Select a branch'),
  routeId: z.string().optional().nullable(),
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
    routes: [],
    staff: [],
  });
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      retailerId: '',
      branchId: '',
      routeId: '',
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
        const [r, b, rt, s] = await Promise.all([
          fetchApi<LookupItem[]>(`/api/v1/masters/retailers?pageSize=200`),
          fetchApi<LookupItem[]>(`/api/v1/masters/branches?pageSize=50`),
          fetchApi<LookupItem[]>(`/api/v1/masters/routes?pageSize=50`),
          fetchApi<LookupItem[]>(`/api/v1/masters/staff?pageSize=100`),
        ]);
        setLookup({
          retailers: r ?? [],
          branches: b ?? [],
          routes: rt ?? [],
          staff: s ?? [],
        });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const onSubmit = async (values: any) => {
    try {
      await apiFetch('/api/v1/sales/collections', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      toast.success('Collection recorded');
      router.push('/sales/collections');
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to record collection');
    }
  };

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  return (
    <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Record collection</h2>
          <p className="text-sm text-muted-foreground">Record a payment received from a retailer.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Collection details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="retailerId">Retailer</Label>
            <Select {...(register('retailerId') as any)} id="retailerId">
              <option value="" key="placeholder">
                Select retailer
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
          </div>
          <div>
            <Label htmlFor="receiptDate">Receipt date</Label>
            <Input id="receiptDate" type="date" {...(register('receiptDate') as any)} />
          </div>
          <div>
            <Label htmlFor="amount">Amount</Label>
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
            <Label htmlFor="paymentMethod">Payment method</Label>
            <Select
              onValueChange={(v: string) => setValue('paymentMethod', v as any)}
              defaultValue="cash"
              {...(register('paymentMethod') as any)}
            >
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="bank">Bank transfer</option>
              <option value="wallet">Wallet</option>
            </Select>
          </div>
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="referenceNo">Reference no.</Label>
            <Input id="referenceNo" {...(register('referenceNo') as any)} />
          </div>
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Input id="notes" {...(register('notes') as any)} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} variant="default">
          {isSubmitting ? <Save className="h-3.5 w-3.5" /> : null}
          {isSubmitting ? 'Recording…' : 'Record collection'}
        </Button>
      </div>
    </form>
  );
}
