"use client";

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

const formSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  ownerName: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  outletClass: z.enum(['A', 'B', 'C']),
  status: z.enum(['pending', 'active', 'blocked']),
});

type FormValues = z.infer<typeof formSchema>;

export default function NewRetailerPage() {
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      ownerName: '',
      phone: '',
      outletClass: 'C',
      status: 'active',
    },
  });

  const onSubmit = async (values: any) => {
    try {
      const payload = {
        ...values,
        ownerName: values.ownerName?.trim() || null,
        phone: values.phone?.trim() || null,
      };
      await apiFetch('/api/masters/retailers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast.success('Customer added');
      router.push('/masters/retailers');
      router.refresh();
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to add customer');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Add customer</h2>
          <p className="text-sm text-muted-foreground">Register a new shop or customer.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="name">Customer name</Label>
            <Input id="name" {...(register('name') as any)} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div>
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" {...(register('phone') as any)} />
          </div>
          <details className="col-span-full">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              More options
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="ownerName">Owner name</Label>
                <Input id="ownerName" {...(register('ownerName') as any)} />
              </div>
              <div>
                <Label htmlFor="outletClass">Customer size</Label>
                <Select defaultValue="C" {...(register('outletClass') as any)}>
                  <option value="A">A (large)</option>
                  <option value="B">B (medium)</option>
                  <option value="C">C (small)</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="status">Status</Label>
                <Select defaultValue="active" {...(register('status') as any)}>
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="blocked">Blocked</option>
                </Select>
              </div>
            </div>
          </details>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} variant="default">
          {isSubmitting ? <Save className="h-3.5 w-3.5" /> : null}
          {isSubmitting ? 'Saving…' : 'Save customer'}
        </Button>
      </div>
    </form>
  );
}

