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
import { CategoryPicker } from '@/components/category-picker';

interface LookupItem {
  id: string;
  code: string;
  name: string;
}

interface TaxGroupItem extends LookupItem {
  rate: number;
}

interface LookupData {
  companies: LookupItem[];
  categories: LookupItem[];
  taxGroups: TaxGroupItem[];
}

const numberField = (fallback = 0) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? fallback : Number(value)),
    z.number().nonnegative(),
  );

const shelfLifeDatePattern = /^(\d{2})-(\d{2})-(\d{4})$/;

function parseShelfLifeDate(value: string): number | null {
  const match = shelfLifeDatePattern.exec(value.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - todayUtc) / 86_400_000);
}

const formSchema = z.object({
  code: z.string().trim().min(1, 'Serial no is required'),
  name: z.string().trim().min(1, 'Name is required'),
  barcode: z.string().trim().optional().nullable(),
  companyId: z.string().min(1, 'Company is required'),
  categoryId: z.string().optional().nullable(),
  taxGroupId: z.string().optional().nullable(),
  baseUom: z.string().trim().min(1, 'Unit is required'),
  packSize: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? 1 : Number(value)),
    z.number().positive('Pack size must be greater than 0'),
  ),
  purchasePrice: numberField(0),
  tradePrice: numberField(0),
  trackBatch: z.boolean().default(false),
  trackExpiry: z.boolean().default(false),
  shelfLifeDate: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? '' : String(value).trim()),
    z
      .string()
      .refine((value) => value === '' || parseShelfLifeDate(value) !== null, {
        message: 'Use DD-MM-YYYY (e.g. 12-03-2029)',
      })
      .refine((value) => value === '' || (parseShelfLifeDate(value) ?? 0) > 0, {
        message: 'Date must be in the future',
      }),
  ),
  minStock: numberField(0),
  status: z.enum(['active', 'discontinued']),
});

type FormValues = z.infer<typeof formSchema>;

async function fetchApi<T>(path: string): Promise<T | null> {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return (body as { data?: T }).data ?? null;
}

export default function NewProductPage() {
  const [lookup, setLookup] = useState<LookupData>({
    companies: [],
    categories: [],
    taxGroups: [],
  });
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema) as any,
    defaultValues: {
      code: '',
      name: '',
      barcode: '',
      companyId: '',
      categoryId: '',
      taxGroupId: '',
      baseUom: 'PCS',
      packSize: 1,
      purchasePrice: 0,
      tradePrice: 0,
      trackBatch: false,
      trackExpiry: false,
      shelfLifeDate: '',
      minStock: 0,
      status: 'active',
    },
  });

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchApi<LookupData>('/api/masters/products/lookups');
        const next: LookupData = data ?? { companies: [], categories: [], taxGroups: [] };
        setLookup(next);
        if (next.companies.length > 0) {
          setValue('companyId', next.companies[0].id);
        }
      } catch {
        toast.error('Could not load product options');
      } finally {
        setLoading(false);
      }
    })();
  }, [setValue]);

  const onSubmit = async (values: FormValues) => {
    try {
      const payload = {
        code: values.code,
        name: values.name,
        barcode: values.barcode?.trim() || null,
        companyId: values.companyId,
        categoryId: values.categoryId || null,
        taxGroupId: values.taxGroupId ?? null,
        baseUom: values.baseUom,
        packSize: values.packSize,
        purchasePrice: values.purchasePrice,
        tradePrice: values.tradePrice,
        trackBatch: values.trackBatch,
        trackExpiry: values.trackExpiry,
        shelfLifeDays: values.shelfLifeDate ? parseShelfLifeDate(values.shelfLifeDate) : null,
        minStock: values.minStock,
        status: values.status,
      };
      await apiFetch('/api/masters/products', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast.success('Product added');
      router.push('/inventory/products');
      router.refresh();
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to add product');
    }
  };

  if (loading) return <div className="py-20 text-center">Loading…</div>;

  return (
    <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Add product</h2>
          <p className="text-sm text-muted-foreground">Add a new product to your catalog.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Product details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="code">Serial no</Label>
            <Input id="code" {...(register('code') as any)} />
            {errors.code && <p className="text-xs text-destructive">{errors.code.message}</p>}
          </div>
          <div className="col-span-full lg:col-span-2">
            <Label htmlFor="name">Product name</Label>
            <Input id="name" {...(register('name') as any)} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div>
            <Label htmlFor="companyId">Company</Label>
            <Select id="companyId" {...(register('companyId') as any)}>
              <option value="" key="placeholder">
                Select company
              </option>
              {lookup.companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.code} — {company.name}
                </option>
              ))}
            </Select>
            {errors.companyId && (
              <p className="text-xs text-destructive">{errors.companyId.message}</p>
            )}
            {lookup.companies.length === 0 && (
              <p className="text-xs text-destructive">Create a company before adding products.</p>
            )}
          </div>
          <CategoryPicker
            categories={lookup.categories}
            value={watch('categoryId') ?? ''}
            onChange={(id) => setValue('categoryId', id)}
          />
          <details className="col-span-full">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              More options
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="barcode">Barcode</Label>
                <Input id="barcode" {...(register('barcode') as any)} />
              </div>
              <div>
                <Label htmlFor="taxGroupId">Tax group</Label>
                <Select id="taxGroupId" {...(register('taxGroupId') as any)}>
                  <option value="" key="placeholder">
                    Select tax group
                  </option>
                  {lookup.taxGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.code} — {group.name} ({group.rate}%)
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="status">Status</Label>
                <Select id="status" defaultValue="active" {...(register('status') as any)}>
                  <option value="active">Active</option>
                  <option value="discontinued">Discontinued</option>
                </Select>
              </div>
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Units and pricing</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="baseUom">Unit (e.g. box, packet)</Label>
            <Input id="baseUom" {...(register('baseUom') as any)} />
            {errors.baseUom && <p className="text-xs text-destructive">{errors.baseUom.message}</p>}
          </div>
          <div>
            <Label htmlFor="packSize">Pack size</Label>
            <Input
              id="packSize"
              type="number"
              step="1"
              {...(register('packSize') as any)}
            />
            {errors.packSize && (
              <p className="text-xs text-destructive">{errors.packSize.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="purchasePrice">Buying price</Label>
            <Input
              id="purchasePrice"
              type="number"
              step="0.01"
              {...(register('purchasePrice') as any)}
            />
          </div>
          <div>
            <Label htmlFor="tradePrice">Selling price</Label>
            <Input id="tradePrice" type="number" step="0.01" {...(register('tradePrice') as any)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tracking and stock</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex items-center gap-2 pt-6">
            <input id="trackBatch" type="checkbox" className="h-4 w-4" {...(register('trackBatch') as any)} />
            <Label htmlFor="trackBatch">Track batch</Label>
          </div>
          <div className="flex items-center gap-2 pt-6">
            <input id="trackExpiry" type="checkbox" className="h-4 w-4" {...(register('trackExpiry') as any)} />
            <Label htmlFor="trackExpiry">Track expiry</Label>
          </div>
          <div>
            <Label htmlFor="shelfLifeDate">Shelf life / expiry date (DD-MM-YYYY)</Label>
            <Input
              id="shelfLifeDate"
              type="text"
              inputMode="numeric"
              placeholder="12-03-2029"
              {...(register('shelfLifeDate') as any)}
            />
            {errors.shelfLifeDate && (
              <p className="text-xs text-destructive">{errors.shelfLifeDate.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="minStock">Min stock</Label>
            <Input id="minStock" type="number" step="1" {...(register('minStock') as any)} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} variant="default">
          {isSubmitting ? <Save className="h-3.5 w-3.5" /> : null}
          {isSubmitting ? 'Saving…' : 'Save product'}
        </Button>
      </div>
    </form>
  );
}
