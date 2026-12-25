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
  code: string;
  name: string;
}

interface BrandItem extends LookupItem {
  companyId: string | null;
}

interface TaxGroupItem extends LookupItem {
  rate: number;
}

interface LookupData {
  companies: LookupItem[];
  brands: BrandItem[];
  categories: LookupItem[];
  taxGroups: TaxGroupItem[];
}

const numberField = (fallback = 0) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? fallback : Number(value)),
    z.number().nonnegative(),
  );

const formSchema = z.object({
  code: z.string().trim().min(1, 'Code is required'),
  name: z.string().trim().min(1, 'Name is required'),
  nameUr: z.string().trim().optional().nullable(),
  barcode: z.string().trim().optional().nullable(),
  description: z.string().trim().optional().nullable(),
  companyId: z.string().min(1, 'Company is required'),
  brandId: z.string().optional().nullable(),
  categoryId: z.string().optional().nullable(),
  taxGroupId: z.string().optional().nullable(),
  baseUom: z.string().trim().min(1, 'Unit is required'),
  packSize: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? 1 : Number(value)),
    z.number().positive('Pack size must be greater than 0'),
  ),
  mrp: numberField(0),
  purchasePrice: numberField(0),
  tradePrice: numberField(0),
  retailerMarginPct: numberField(0),
  trackBatch: z.boolean().default(false),
  trackExpiry: z.boolean().default(false),
  shelfLifeDays: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : Number(value)),
    z.number().int().positive().nullable().optional(),
  ),
  minStock: numberField(0),
  reorderLevel: numberField(0),
  maxStock: numberField(0),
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
    brands: [],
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
      nameUr: '',
      barcode: '',
      description: '',
      companyId: '',
      brandId: '',
      categoryId: '',
      taxGroupId: '',
      baseUom: 'PCS',
      packSize: 1,
      mrp: 0,
      purchasePrice: 0,
      tradePrice: 0,
      retailerMarginPct: 0,
      trackBatch: false,
      trackExpiry: false,
      shelfLifeDays: null,
      minStock: 0,
      reorderLevel: 0,
      maxStock: 0,
      status: 'active',
    },
  });

  const selectedCompany = watch('companyId');
  const brands = selectedCompany
    ? lookup.brands.filter((brand) => !brand.companyId || brand.companyId === selectedCompany)
    : lookup.brands;

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchApi<LookupData>('/api/masters/products/lookups');
        const next: LookupData = data ?? { companies: [], brands: [], categories: [], taxGroups: [] };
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
        ...values,
        nameUr: values.nameUr?.trim() || null,
        barcode: values.barcode?.trim() || null,
        description: values.description?.trim() || null,
        brandId: values.brandId || null,
        categoryId: values.categoryId || null,
        taxGroupId: values.taxGroupId || null,
        shelfLifeDays: values.shelfLifeDays ?? null,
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
            <Label htmlFor="code">Code</Label>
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
          <details className="col-span-full">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              More options
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="nameUr">Urdu name</Label>
                <Input id="nameUr" dir="rtl" {...(register('nameUr') as any)} />
              </div>
              <div>
                <Label htmlFor="barcode">Barcode</Label>
                <Input id="barcode" {...(register('barcode') as any)} />
              </div>
              <div>
                <Label htmlFor="description">Description</Label>
                <Input id="description" {...(register('description') as any)} />
              </div>
              <div>
                <Label htmlFor="brandId">Brand</Label>
                <Select id="brandId" {...(register('brandId') as any)}>
                  <option value="" key="placeholder">
                    Select brand
                  </option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="categoryId">Category</Label>
                <Select id="categoryId" {...(register('categoryId') as any)}>
                  <option value="" key="placeholder">
                    Select category
                  </option>
                  {lookup.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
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
            <Label htmlFor="retailerMarginPct">Customer margin %</Label>
            <Input
              id="retailerMarginPct"
              type="number"
              step="0.01"
              {...(register('retailerMarginPct') as any)}
            />
          </div>
          <div>
            <Label htmlFor="mrp">MRP (max retail price)</Label>
            <Input id="mrp" type="number" step="0.01" {...(register('mrp') as any)} />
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
            <Label htmlFor="shelfLifeDays">Shelf life (days)</Label>
            <Input
              id="shelfLifeDays"
              type="number"
              step="1"
              {...(register('shelfLifeDays', { setValueAs: (v: string) => (v === '' || v === null || v === undefined ? null : Number(v)) }) as any)}
            />
          </div>
          <div>
            <Label htmlFor="minStock">Min stock</Label>
            <Input id="minStock" type="number" step="1" {...(register('minStock') as any)} />
          </div>
          <div>
            <Label htmlFor="reorderLevel">Reorder level</Label>
            <Input id="reorderLevel" type="number" step="1" {...(register('reorderLevel') as any)} />
          </div>
          <div>
            <Label htmlFor="maxStock">Max stock</Label>
            <Input id="maxStock" type="number" step="1" {...(register('maxStock') as any)} />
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
