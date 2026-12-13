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
  branches: LookupItem[];
  routes: LookupItem[];
}

const formSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  ownerName: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  email: z.string().email('Invalid email').optional().nullable(),
  routeId: z.string().optional().nullable(),
  outletClass: z.enum(['A', 'B', 'C']),
  creditLimit: z.coerce.number().nonnegative(),
  creditDays: z.coerce.number().int().nonnegative(),
  status: z.enum(['pending', 'active', 'blocked']),
});

type FormValues = z.infer<typeof formSchema>;

async function fetchApi<T>(path: string): Promise<T | null> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return (body as { data?: T }).data ?? null;
}

export default function NewRetailerPage() {
  const [lookup, setLookup] = useState<LookupData>({ branches: [], routes: [] });
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      code: '',
      name: '',
      ownerName: '',
      phone: '',
      email: '',
      routeId: '',
      outletClass: 'C',
      creditLimit: 0,
      creditDays: 0,
      status: 'active',
    },
  });

  useEffect(() => {
    (async () => {
      try {
        const [rt] = await Promise.all([
          fetchApi<LookupItem[]>(`/api/v1/masters/routes?pageSize=50`),
        ]);
        setLookup({ branches: [], routes: rt ?? [] });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const onSubmit = async (values: any) => {
    try {
      await apiFetch('/api/v1/masters/retailers', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      toast.success('Retailer created');
      router.push('/masters/retailers');
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to create retailer');
    }
  };

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  return (
    <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Add retailer</h2>
          <p className="text-sm text-muted-foreground">Register a new retail outlet.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Retailer details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="code">Code</Label>
            <Input id="code" {...(register('code') as any)} />
            {errors.code && <p className="text-xs text-destructive">{errors.code.message}</p>}
          </div>
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" {...(register('name') as any)} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div>
            <Label htmlFor="ownerName">Owner name</Label>
            <Input id="ownerName" {...(register('ownerName') as any)} />
          </div>
          <div>
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" {...(register('phone') as any)} />
          </div>
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" {...(register('email') as any)} />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>
          <div>
            <Label htmlFor="routeId">Route</Label>
            <Select {...(register('routeId') as any)} id="routeId">
              <option value="" key="placeholder">
                Select route
              </option>
              {lookup.routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="outletClass">Outlet class</Label>
            <Select
              onValueChange={(v: string) => setValue('outletClass', v as any)}
              defaultValue="C"
              {...(register('outletClass') as any)}
            >
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="creditLimit">Credit limit</Label>
            <Input
              id="creditLimit"
              type="number"
              step="0.0001"
              {...(register('creditLimit', { valueAsNumber: true }) as any)}
            />
          </div>
          <div>
            <Label htmlFor="creditDays">Credit days</Label>
            <Input
              id="creditDays"
              type="number"
              step="1"
              {...(register('creditDays', { valueAsNumber: true }) as any)}
            />
          </div>
          <div>
            <Label htmlFor="status">Status</Label>
            <Select
              onValueChange={(v: string) => setValue('status', v as any)}
              defaultValue="active"
              {...(register('status') as any)}
            >
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="blocked">Blocked</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} variant="default">
          {isSubmitting ? <Save className="h-3.5 w-3.5" /> : null}
          {isSubmitting ? 'Creating…' : 'Create retailer'}
        </Button>
      </div>
    </form>
  );
}
