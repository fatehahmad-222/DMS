"use client";

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Button,
  Input,
  Label,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@dms/ui';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@dms/shared';

interface LookupItem {
  id: string;
  name: string;
  code: string;
}

interface LookupData {
  retailers: LookupItem[];
  products: Array<LookupItem & { tradePrice: number }>;
  branches: LookupItem[];
  warehouses: LookupItem[];
  staff: LookupItem[];
}

const lineSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  qty: z.coerce.number().positive('Qty must be > 0'),
  unitPrice: z.coerce.number().nonnegative(),
  discountPct: z.coerce.number().nonnegative().max(100),
  taxRate: z.coerce.number().nonnegative(),
});

const formSchema = z.object({
  retailerId: z.string().min(1, 'Select a customer'),
  branchId: z.string().min(1, 'Select a branch'),
  warehouseId: z.string().min(1, 'Select a warehouse'),
  salesmanStaffId: z.string().optional().nullable(),
  invoiceDate: z.coerce.date(),
  dueDate: z.string().optional().nullable(),
  lines: z.array(lineSchema).min(1, 'Add at least one line'),
  notes: z.string().optional().nullable(),
});

type FormValues = z.infer<typeof formSchema>;

interface InvoiceDetail {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  status: string;
  retailerId: string;
  branchId: string;
  warehouseId: string;
  salesmanStaffId: string | null;
  notes: string;
  lines: Array<{
    productId: string;
    qty: number;
    unitPrice: number;
    discountPct: number;
    taxRate: number;
  }>;
}

async function fetchApi<T>(path: string): Promise<T | null> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return (body as { data?: T }).data ?? null;
}

export function SalesInvoiceForm({ id }: { id?: string }) {
  const [lookup, setLookup] = useState<LookupData>({
    retailers: [],
    products: [],
    branches: [],
    warehouses: [],
    staff: [],
  });
  const [loading, setLoading] = useState(true);
  const [invoiceNo, setInvoiceNo] = useState<string | null>(null);
  const [isDraft, setIsDraft] = useState(true);
  const [showMore, setShowMore] = useState(false);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      retailerId: '',
      branchId: '',
      warehouseId: '',
      salesmanStaffId: '',
      invoiceDate: new Date().toISOString().slice(0, 10) as any,
      dueDate: new Date().toISOString().slice(0, 10) as any,
      lines: [{ productId: '', qty: 1, unitPrice: 0, discountPct: 0, taxRate: 0 }] as any,
      notes: '',
    },
  });

  const lines = watch('lines');

  useEffect(() => {
    (async () => {
      try {
        const [r, p, b, w, s, existing] = await Promise.all([
          fetchApi<LookupItem[]>(`/api/masters/retailers?pageSize=200`),
          fetchApi<Array<LookupItem & { tradePrice: number }>>(`/api/masters/products?pageSize=200`),
          fetchApi<LookupItem[]>(`/api/masters/branches?pageSize=50`),
          fetchApi<LookupItem[]>(`/api/masters/warehouses?pageSize=50`),
          fetchApi<LookupItem[]>(`/api/masters/staff?pageSize=100`),
          id ? fetchApi<InvoiceDetail>(`/api/sales/invoices/${id}`) : Promise.resolve(null),
        ]);
        setLookup({
          retailers: r ?? [],
          products: p ?? [],
          branches: b ?? [],
          warehouses: w ?? [],
          staff: s ?? [],
        });
        if (existing) {
          setInvoiceNo(existing.invoiceNo);
          setIsDraft(existing.status === 'draft');
          reset({
            retailerId: existing.retailerId ?? '',
            branchId: existing.branchId ?? '',
            warehouseId: existing.warehouseId ?? '',
            salesmanStaffId: existing.salesmanStaffId ?? '',
            invoiceDate: String(existing.invoiceDate).slice(0, 10) as any,
            dueDate: existing.dueDate ? String(existing.dueDate).slice(0, 10) : '',
            lines: (existing.lines ?? []).map((line) => ({
              productId: line.productId,
              qty: line.qty,
              unitPrice: line.unitPrice,
              discountPct: line.discountPct,
              taxRate: line.taxRate,
            })) as any,
            notes: existing.notes ?? '',
          });
          setShowMore(!isDraft || Boolean(existing.dueDate) || Boolean(existing.notes));
        } else {
          if ((b ?? []).length === 1) setValue('branchId', b![0]!.id);
          if ((w ?? []).length === 1) setValue('warehouseId', w![0]!.id);
        }
      } catch (e: any) {
        toast.error(e?.message ?? 'Could not load invoice');
      } finally {
        setLoading(false);
      }
    })();
  }, [id, reset, setValue]);

  const addLine = () => {
    setValue('lines', [...getValues('lines'), { productId: '', qty: 1, unitPrice: 0, discountPct: 0, taxRate: 0 }] as any);
  };

  const removeLine = (index: number) => {
    const current = getValues('lines');
    if (current.length > 1) setValue('lines', current.filter((_, i) => i !== index));
  };

  const subtotal = (lines ?? []).reduce((s, l) => s + Number(l.qty) * Number(l.unitPrice), 0);
  const total = (lines ?? []).reduce(
    (s, l) => s + Number(l.qty) * Number(l.unitPrice) * (1 - Number(l.discountPct) / 100) * (1 + Number(l.taxRate) / 100),
    0,
  );

  const onSubmit = async (values: any) => {
    try {
      if (id) {
        const payload = isDraft
          ? {
              ...values,
              salesmanStaffId: values.salesmanStaffId || null,
              dueDate: values.dueDate ?? null,
              notes: values.notes?.trim() || null,
            }
          : { dueDate: values.dueDate ?? null, notes: values.notes?.trim() || null };
        await apiFetch(`/api/sales/invoices/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast.success('Invoice saved');
        router.push(`/sales/invoices/${id}`);
      } else {
        const payload = {
          ...values,
          salesmanStaffId: values.salesmanStaffId || null,
          dueDate: values.dueDate ?? null,
          notes: values.notes?.trim() || null,
        };
        await apiFetch('/api/sales/invoices', { method: 'POST', body: JSON.stringify(payload) });
        toast.success('Invoice saved');
        router.push('/sales/invoices');
      }
      router.refresh();
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to save invoice');
    }
  };

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  return (
    <form onSubmit={handleSubmit(onSubmit as any, () => setShowMore(true))} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          {id ? (
            <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
              <Link href={`/sales/invoices/${id}`}>
                <ArrowLeft className="h-4 w-4" />
                Invoice details
              </Link>
            </Button>
          ) : null}
          <h2 className="text-2xl font-semibold tracking-tight">{id ? `Edit ${invoiceNo ?? 'invoice'}` : 'New invoice'}</h2>
          <p className="text-sm text-muted-foreground">
            {id && !isDraft
              ? 'This invoice is completed. You can update the due date and notes.'
              : 'Record a sale to a customer.'}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Invoice details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="retailerId">Customer</Label>
            <Select {...(register('retailerId') as any)} id="retailerId" disabled={!isDraft}>
              <option value="" key="placeholder">Select customer</option>
              {lookup.retailers.map((r) => (
                <option key={r.id} value={r.id}>{r.code} — {r.name}</option>
              ))}
            </Select>
            {errors.retailerId && <p className="text-xs text-destructive">{errors.retailerId.message}</p>}
          </div>
          <div>
            <Label htmlFor="invoiceDate">Invoice date</Label>
            <Input id="invoiceDate" type="date" {...(register('invoiceDate') as any)} disabled={!isDraft} />
          </div>
          <details className="col-span-full" open={showMore} onToggle={(event) => setShowMore(event.currentTarget.open)}>
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">More options</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="branchId">Branch</Label>
                <Select {...(register('branchId') as any)} id="branchId" disabled={!isDraft}>
                  <option value="" key="placeholder">Select branch</option>
                  {lookup.branches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
                </Select>
                {errors.branchId && <p className="text-xs text-destructive">{errors.branchId.message}</p>}
              </div>
              <div>
                <Label htmlFor="warehouseId">Warehouse</Label>
                <Select {...(register('warehouseId') as any)} id="warehouseId" disabled={!isDraft}>
                  <option value="" key="placeholder">Select warehouse</option>
                  {lookup.warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}
                </Select>
                {errors.warehouseId && <p className="text-xs text-destructive">{errors.warehouseId.message}</p>}
              </div>
              <div>
                <Label htmlFor="dueDate">Payment due date</Label>
                <Input id="dueDate" type="date" {...(register('dueDate') as any)} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="notes">Notes</Label>
                <Input id="notes" {...(register('notes') as any)} placeholder="Optional" />
              </div>
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Items</CardTitle>
          {isDraft ? (
            <Button type="button" variant="outline" size="sm" onClick={addLine}>
              <Plus className="h-3.5 w-3.5" /> Add item
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="text-center">Qty</TableHead>
                <TableHead className="text-end">Unit price</TableHead>
                <TableHead className="text-center">Discount %</TableHead>
                <TableHead className="text-center">Tax %</TableHead>
                <TableHead className="text-end">Line total</TableHead>
                {isDraft ? <TableHead className="text-center" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(lines ?? []).map((line, index) => (
                <TableRow key={index}>
                  <TableCell className="max-w-[16rem]">
                    <Select
                      {...(register(`lines.${index}.productId`) as any)}
                      disabled={!isDraft}
                      onChange={(event) => {
                        const value = event.target.value;
                        setValue(`lines.${index}.productId`, value);
                        const product = lookup.products.find((item) => item.id === value);
                        if (product) setValue(`lines.${index}.unitPrice`, product.tradePrice);
                      }}
                    >
                      <option value="" key="placeholder">Select product</option>
                      {lookup.products.map((p) => (
                        <option key={p.id} value={p.id}>{p.code} — {p.name} ({formatMoney(p.tradePrice)})</option>
                      ))}
                    </Select>
                  </TableCell>
                  <TableCell className="text-center">
                    <Input type="number" step="0.0001" {...(register(`lines.${index}.qty`, { valueAsNumber: true }) as any)} disabled={!isDraft} />
                  </TableCell>
                  <TableCell className="text-end">
                    <Input type="number" step="0.0001" {...(register(`lines.${index}.unitPrice`, { valueAsNumber: true }) as any)} disabled={!isDraft} />
                  </TableCell>
                  <TableCell className="text-center">
                    <Input type="number" step="0.01" {...(register(`lines.${index}.discountPct`, { valueAsNumber: true }) as any)} disabled={!isDraft} />
                  </TableCell>
                  <TableCell className="text-center">
                    <Input type="number" step="0.01" {...(register(`lines.${index}.taxRate`, { valueAsNumber: true }) as any)} disabled={!isDraft} />
                  </TableCell>
                  <TableCell className="text-end font-mono text-xs">
                    {formatMoney(Number(line.qty) * Number(line.unitPrice))}
                  </TableCell>
                  {isDraft ? (
                    <TableCell className="text-center">
                      <Button type="button" variant="destructive" size="sm" onClick={() => removeLine(index)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              <TableRow>
                <TableCell colSpan={5} />
                <TableCell className="text-end font-semibold">{formatMoney(subtotal)}</TableCell>
                {isDraft ? <TableCell /> : null}
              </TableRow>
              <TableRow>
                <TableCell colSpan={5} />
                <TableCell className="text-end font-semibold text-primary">{formatMoney(total)}</TableCell>
                {isDraft ? <TableCell /> : null}
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} variant="default">
          {isSubmitting ? <Save className="h-3.5 w-3.5" /> : null}
          {isSubmitting ? 'Saving…' : 'Save invoice'}
        </Button>
      </div>
    </form>
  );
}
