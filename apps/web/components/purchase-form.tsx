"use client";

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dms/ui';
import { ArrowLeft, CheckCircle2, Plus, Save, Trash2 } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { apiFetch } from '@/lib/api';

export type PurchaseKind = 'order' | 'receipt' | 'invoice';

interface LookupItem {
  id: string;
  code: string;
  name: string;
}

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
  branchId: string | null;
}

interface ProductItem {
  id: string;
  code: string;
  name: string;
  packSize: number;
  uom: string;
  purchasePrice: number;
  tradePrice: number;
  taxRate: number;
}

interface PurchaseOrderLookup {
  id: string;
  poNo: string;
  supplierId: string;
  warehouseId: string;
  branchId: string;
}

interface GrnLookup {
  id: string;
  grnNo: string;
  supplierId: string;
  branchId: string;
}

interface Lookups {
  branches: LookupItem[];
  suppliers: LookupItem[];
  warehouses: WarehouseItem[];
  companies: LookupItem[];
  products: ProductItem[];
  purchaseOrders: PurchaseOrderLookup[];
  grns: GrnLookup[];
}

interface LineRow {
  key: string;
  productId: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  qty: string;
  qtyDamaged: string;
  unitCost: string;
  taxRate: string;
}

interface DocumentData {
  id?: string;
  status?: string;
  branchId?: string;
  companyId?: string;
  supplierId?: string;
  warehouseId?: string;
  purchaseOrderId?: string;
  grnId?: string;
  orderDate?: string;
  expectedDate?: string;
  receiptDate?: string;
  invoiceDate?: string;
  dueDate?: string;
  supplierInvoiceNo?: string;
  supplierInvoiceDate?: string;
  freightAmount?: number;
  notes?: string;
  lines?: Array<{
    productId: string;
    batchNo?: string;
    mfgDate?: string;
    expiryDate?: string;
    qty?: number;
    qtyReceived?: number;
    qtyDamaged?: number;
    unitCost?: number;
    taxRate?: number;
  }>;
}

const config: Record<
  PurchaseKind,
  {
    title: string;
    editTitle: string;
    endpoint: string;
    backHref: string;
    actionPath: 'approve' | 'post';
    actionLabel: string;
    successLabel: string;
    noun: string;
    dateLabel: string;
  }
> = {
  order: {
    title: 'Add purchase order',
    editTitle: 'Purchase order',
    endpoint: '/api/purchases/orders',
    backHref: '/purchases/orders',
    actionPath: 'approve',
    actionLabel: 'Approve',
    successLabel: 'Purchase order approved.',
    noun: 'purchase order',
    dateLabel: 'Order date',
  },
  receipt: {
    title: 'Add goods receipt',
    editTitle: 'Goods receipt',
    endpoint: '/api/purchases/receipts',
    backHref: '/purchases/receipts',
    actionPath: 'post',
    actionLabel: 'Post receipt',
    successLabel: 'Goods receipt saved.',
    noun: 'goods receipt',
    dateLabel: 'Receipt date',
  },
  invoice: {
    title: 'Add supplier bill',
    editTitle: 'Supplier bill',
    endpoint: '/api/purchases/invoices',
    backHref: '/purchases/invoices',
    actionPath: 'post',
    actionLabel: 'Save bill',
    successLabel: 'Supplier bill saved.',
    noun: 'supplier bill',
    dateLabel: 'Bill date',
  },
};

let lineCounter = 0;
function emptyLine(taxRate = '0'): LineRow {
  lineCounter += 1;
  return {
    key: `line-${Date.now()}-${lineCounter}`,
    productId: '',
    batchNo: '',
    mfgDate: '',
    expiryDate: '',
    qty: '1',
    qtyDamaged: '0',
    unitCost: '',
    taxRate,
  };
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export interface PurchaseFormProps {
  kind: PurchaseKind;
  id?: string;
}

export function PurchaseForm({ kind, id }: PurchaseFormProps) {
  const cfg = config[kind];
  const router = useRouter();
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('draft');
  const [showMore, setShowMore] = useState(false);

  const [supplierId, setSupplierId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [purchaseOrderId, setPurchaseOrderId] = useState('');
  const [grnId, setGrnId] = useState('');
  const [docDate, setDocDate] = useState('');
  const [secondDate, setSecondDate] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState('');
  const [freightAmount, setFreightAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineRow[]>([emptyLine()]);
  const [saving, setSaving] = useState<'' | 'draft' | 'action'>('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [lookupData, docData] = await Promise.all([
          apiFetch<Lookups>('/api/purchases/lookups'),
          id ? apiFetch<DocumentData>(`${cfg.endpoint}/${id}`) : Promise.resolve(null),
        ]);
        if (!active) return;
        setLookups(lookupData);

        if (docData) {
          setStatus(docData.status ?? 'draft');
          setSupplierId(docData.supplierId ?? '');
          setBranchId(docData.branchId ?? '');
          setWarehouseId(docData.warehouseId ?? '');
          setCompanyId(docData.companyId ?? '');
          setPurchaseOrderId(docData.purchaseOrderId ?? '');
          setGrnId(docData.grnId ?? '');
          setFreightAmount(String(docData.freightAmount ?? 0));
          setNotes(docData.notes ?? '');
          setSupplierInvoiceNo(docData.supplierInvoiceNo ?? '');
          setSupplierInvoiceDate(docData.supplierInvoiceDate ?? '');
          if (kind === 'order') {
            setDocDate(docData.orderDate ?? '');
            setSecondDate(docData.expectedDate ?? '');
          } else if (kind === 'receipt') {
            setDocDate(docData.receiptDate ?? '');
          } else {
            setDocDate(docData.invoiceDate ?? '');
            setSecondDate(docData.dueDate ?? '');
          }
          const loadedLines = (docData.lines ?? []).map((line) => {
            lineCounter += 1;
            return {
              key: `line-${Date.now()}-${lineCounter}`,
              productId: line.productId,
              batchNo: line.batchNo ?? '',
              mfgDate: line.mfgDate ?? '',
              expiryDate: line.expiryDate ?? '',
              qty: String(kind === 'receipt' ? (line.qtyReceived ?? line.qty ?? 0) : (line.qty ?? 0)),
              qtyDamaged: String(line.qtyDamaged ?? 0),
              unitCost: String(line.unitCost ?? 0),
              taxRate: String(line.taxRate ?? 0),
            };
          });
          setLines(loadedLines.length > 0 ? loadedLines : [emptyLine()]);
        } else {
          setDocDate(today());
          if (lookupData.branches.length === 1) setBranchId(lookupData.branches[0].id);
          if (lookupData.warehouses.length === 1) setWarehouseId(lookupData.warehouses[0].id);
        }
      } catch (e: any) {
        if (active) setLoadError(e?.message ?? `Could not load this ${cfg.noun}.`);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [cfg.endpoint, cfg.noun, id, kind]);

  const readOnly = Boolean(id) && status !== 'draft';

  const productMap = useMemo(() => {
    const map = new Map<string, ProductItem>();
    for (const product of lookups?.products ?? []) map.set(product.id, product);
    return map;
  }, [lookups]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const line of lines) {
      const qty = Number(line.qty) || 0;
      const damaged = Number(line.qtyDamaged) || 0;
      const accepted = kind === 'receipt' ? Math.max(0, qty - damaged) : qty;
      const base = accepted * (Number(line.unitCost) || 0);
      subtotal += base;
      tax += (base * (Number(line.taxRate) || 0)) / 100;
    }
    const freight = Number(freightAmount) || 0;
    return {
      subtotal: Math.round(subtotal * 10000) / 10000,
      tax: Math.round(tax * 10000) / 10000,
      total: Math.round((subtotal + tax + freight) * 10000) / 10000,
    };
  }, [freightAmount, kind, lines]);

  const updateLine = (key: string, patch: Partial<LineRow>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const onProductChange = (key: string, productId: string) => {
    const product = productMap.get(productId);
    updateLine(key, {
      productId,
      unitCost: product ? String(product.purchasePrice || product.tradePrice || 0) : '',
      taxRate: product ? String(product.taxRate ?? 0) : '0',
    });
  };

  const onPurchaseOrderChange = (value: string) => {
    setPurchaseOrderId(value);
    const po = lookups?.purchaseOrders.find((item) => item.id === value);
    if (po) {
      if (po.supplierId) setSupplierId(po.supplierId);
      if (po.branchId) setBranchId(po.branchId);
      if (po.warehouseId) setWarehouseId(po.warehouseId);
    }
  };

  const onGrnChange = (value: string) => {
    setGrnId(value);
    const grn = lookups?.grns.find((item) => item.id === value);
    if (grn) {
      if (grn.supplierId) setSupplierId(grn.supplierId);
      if (grn.branchId) setBranchId(grn.branchId);
    }
  };

  const buildPayload = () => {
    const cleanLines = lines.map((line) => ({
      productId: line.productId,
      qty: Number(line.qty),
      unitCost: Number(line.unitCost) || 0,
      taxRate: Number(line.taxRate) || 0,
      ...(kind === 'receipt'
        ? {
            batchNo: line.batchNo.trim() || null,
            mfgDate: line.mfgDate || null,
            expiryDate: line.expiryDate || null,
            qtyDamaged: Number(line.qtyDamaged) || 0,
          }
        : {}),
    }));

    const base = {
      supplierId,
      branchId,
      companyId: companyId || null,
      freightAmount: Number(freightAmount) || 0,
      notes: notes.trim() || null,
      lines: cleanLines,
    };

    if (kind === 'order') {
      return {
        ...base,
        warehouseId: warehouseId || null,
        orderDate: docDate,
        expectedDate: secondDate || null,
      };
    }
    if (kind === 'receipt') {
      return {
        ...base,
        warehouseId,
        purchaseOrderId: purchaseOrderId || null,
        receiptDate: docDate,
        supplierInvoiceNo: supplierInvoiceNo.trim() || null,
        supplierInvoiceDate: supplierInvoiceDate || null,
      };
    }
    return {
      ...base,
      grnId: grnId || null,
      invoiceDate: docDate,
      dueDate: secondDate || null,
      supplierInvoiceNo: supplierInvoiceNo.trim() || null,
    };
  };

  const validate = (): string | null => {
    if (!supplierId) return 'Select a supplier.';
    if (!branchId) {
      setShowMore(true);
      window.setTimeout(() => document.getElementById('branchId')?.focus(), 0);
      return 'Select a branch.';
    }
    if (kind === 'receipt' && !warehouseId) {
      setShowMore(true);
      window.setTimeout(() => document.getElementById('warehouseId')?.focus(), 0);
      return 'Select a warehouse.';
    }
    if (!docDate) return `Enter the ${cfg.dateLabel.toLowerCase()}.`;
    if (lines.length === 0) return 'Add at least one item.';
    for (const line of lines) {
      const product = productMap.get(line.productId);
      if (!line.productId) return 'Select a product for every item.';
      const qty = Number(line.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        return `Enter a quantity for ${product?.name ?? 'each product'}.`;
      }
      if (kind === 'receipt') {
        const damaged = Number(line.qtyDamaged) || 0;
        if (damaged < 0 || damaged >= qty) {
          return `Damaged quantity must be less than received quantity for ${product?.name ?? 'each product'}.`;
        }
      }
      const cost = Number(line.unitCost);
      if (!Number.isFinite(cost) || cost < 0) {
        return `Enter a unit cost for ${product?.name ?? 'each product'}.`;
      }
    }
    return null;
  };

  const save = async (mode: 'draft' | 'action') => {
    if (readOnly) return;
    const error = validate();
    if (error) {
      toast.error(error);
      return;
    }
    setSaving(mode);
    try {
      const saved = await apiFetch<{ id: string }>(id ? `${cfg.endpoint}/${id}` : cfg.endpoint, {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(buildPayload()),
      });
      const savedId = saved?.id ?? id;
      if (mode === 'action' && savedId) {
        await apiFetch(`${cfg.endpoint}/${savedId}/${cfg.actionPath}`, { method: 'POST' });
        toast.success(cfg.successLabel);
        router.push(cfg.backHref);
        router.refresh();
        return;
      }
      toast.success('Saved for later.');
      if (!id && savedId) {
        router.push(`${cfg.backHref}/${savedId}`);
      } else {
        setStatus('draft');
        window.location.reload();
      }
    } catch (e: any) {
      toast.error(e?.message ?? `Could not save this ${cfg.noun}.`);
    } finally {
      setSaving('');
    }
  };

  const onAction = async () => {
    if (!id) return;
    setSaving('action');
    try {
      await apiFetch(`${cfg.endpoint}/${id}/${cfg.actionPath}`, { method: 'POST' });
      toast.success(cfg.successLabel);
      router.push(cfg.backHref);
      router.refresh();
    } catch (e: any) {
      toast.error(e?.message ?? `Could not ${cfg.actionLabel.toLowerCase()}.`);
    } finally {
      setSaving('');
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save('draft');
  };

  if (loading) return <p className="py-20 text-center text-sm text-muted-foreground">Loading…</p>;
  if (loadError || !lookups) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-sm text-destructive">{loadError ?? `Could not load this ${cfg.noun}.`}</p>
        <Button asChild variant="outline">
          <Link href={cfg.backHref}>Go back</Link>
        </Button>
      </div>
    );
  }

  const title = id ? `${cfg.editTitle}${readOnly ? '' : ' — edit draft'}` : cfg.title;
  const showWarehouse = kind === 'order' || kind === 'receipt';

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
            <Link href={cfg.backHref}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
            <Badge variant={readOnly ? 'success' : 'muted'}>{status}</Badge>
            {id ? <PrintButton /> : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {kind === 'receipt'
              ? 'Saving adds the accepted quantities to your stock.'
              : kind === 'invoice'
                ? 'Saving records what you bought and what you owe the supplier.'
                : 'Approve a purchase order so it can be received.'}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="supplierId">Supplier</Label>
            <Select
              id="supplierId"
              value={supplierId}
              disabled={readOnly}
              onChange={(event) => setSupplierId(event.target.value)}
            >
              <option value="">Select supplier</option>
              {lookups.suppliers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} — {item.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="docDate">{cfg.dateLabel}</Label>
            <Input
              id="docDate"
              type="date"
              value={docDate}
              disabled={readOnly}
              onChange={(event) => setDocDate(event.target.value)}
            />
          </div>
          <details
            className="sm:col-span-2 lg:col-span-3"
            open={showMore}
            onToggle={(event) => setShowMore(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              More options
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="branchId">Branch</Label>
                <Select
                  id="branchId"
                  value={branchId}
                  disabled={readOnly}
                  onChange={(event) => setBranchId(event.target.value)}
                >
                  <option value="">Select branch</option>
                  {lookups.branches.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="companyId">Company (optional)</Label>
                <Select
                  id="companyId"
                  value={companyId}
                  disabled={readOnly}
                  onChange={(event) => setCompanyId(event.target.value)}
                >
                  <option value="">No company</option>
                  {lookups.companies.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
                </Select>
              </div>
              {showWarehouse ? (
                <div>
                  <Label htmlFor="warehouseId">
                    Warehouse{kind === 'receipt' ? '' : ' (optional)'}
                  </Label>
                  <Select
                    id="warehouseId"
                    value={warehouseId}
                    disabled={readOnly}
                    onChange={(event) => setWarehouseId(event.target.value)}
                  >
                    <option value="">{kind === 'receipt' ? 'Select warehouse' : 'No warehouse'}</option>
                    {lookups.warehouses.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.code} — {item.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
              {kind === 'receipt' ? (
                <div>
                  <Label htmlFor="purchaseOrderId">Purchase order (optional)</Label>
                  <Select
                    id="purchaseOrderId"
                    value={purchaseOrderId}
                    disabled={readOnly}
                    onChange={(event) => onPurchaseOrderChange(event.target.value)}
                  >
                    <option value="">No purchase order</option>
                    {lookups.purchaseOrders.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.poNo}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
              {kind === 'invoice' ? (
                <div>
                  <Label htmlFor="grnId">Goods receipt (optional)</Label>
                  <Select
                    id="grnId"
                    value={grnId}
                    disabled={readOnly}
                    onChange={(event) => onGrnChange(event.target.value)}
                  >
                    <option value="">No goods receipt</option>
                    {lookups.grns.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.grnNo}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
              {kind === 'order' ? (
                <div>
                  <Label htmlFor="secondDate">Expected date (optional)</Label>
                  <Input
                    id="secondDate"
                    type="date"
                    value={secondDate}
                    disabled={readOnly}
                    onChange={(event) => setSecondDate(event.target.value)}
                  />
                </div>
              ) : null}
              {kind === 'invoice' ? (
                <div>
                  <Label htmlFor="secondDate">Payment due date (optional)</Label>
                  <Input
                    id="secondDate"
                    type="date"
                    value={secondDate}
                    disabled={readOnly}
                    onChange={(event) => setSecondDate(event.target.value)}
                  />
                </div>
              ) : null}
              {kind === 'receipt' || kind === 'invoice' ? (
                <>
                  <div>
                    <Label htmlFor="supplierInvoiceNo">Supplier's bill no (optional)</Label>
                    <Input
                      id="supplierInvoiceNo"
                      value={supplierInvoiceNo}
                      disabled={readOnly}
                      onChange={(event) => setSupplierInvoiceNo(event.target.value)}
                    />
                  </div>
                  {kind === 'receipt' ? (
                    <div>
                      <Label htmlFor="supplierInvoiceDate">Supplier bill date (optional)</Label>
                      <Input
                        id="supplierInvoiceDate"
                        type="date"
                        value={supplierInvoiceDate}
                        disabled={readOnly}
                        onChange={(event) => setSupplierInvoiceDate(event.target.value)}
                      />
                    </div>
                  ) : null}
                </>
              ) : null}
              <div>
                <Label htmlFor="freightAmount">Delivery / freight</Label>
                <Input
                  id="freightAmount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={freightAmount}
                  disabled={readOnly}
                  onChange={(event) => setFreightAmount(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="notes">Notes (optional)</Label>
                <Input
                  id="notes"
                  value={notes}
                  disabled={readOnly}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </div>
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Items</CardTitle>
          {!readOnly ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLines((current) => [...current, emptyLine()])}
            >
              <Plus className="h-3.5 w-3.5" />
              Add item
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[220px]">Product</TableHead>
                  {kind === 'receipt' ? (
                    <>
                      <TableHead className="min-w-[120px]">Batch no</TableHead>
                      <TableHead className="min-w-[140px]">Expiry</TableHead>
                    </>
                  ) : null}
                  <TableHead className="min-w-[90px]">Qty</TableHead>
                  {kind === 'receipt' ? <TableHead className="min-w-[90px]">Damaged</TableHead> : null}
                  <TableHead className="min-w-[110px]">Unit cost</TableHead>
                  <TableHead className="min-w-[80px]">Tax %</TableHead>
                  <TableHead className="min-w-[110px] text-end">Line total</TableHead>
                  {!readOnly ? <TableHead className="w-12" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line) => {
                  const product = productMap.get(line.productId);
                  const qty = Number(line.qty) || 0;
                  const damaged = Number(line.qtyDamaged) || 0;
                  const accepted = kind === 'receipt' ? Math.max(0, qty - damaged) : qty;
                  const base = accepted * (Number(line.unitCost) || 0);
                  const lineTotal = base + (base * (Number(line.taxRate) || 0)) / 100;
                  return (
                    <TableRow key={line.key}>
                      <TableCell>
                        <Select
                          aria-label="Product"
                          value={line.productId}
                          disabled={readOnly}
                          onChange={(event) => onProductChange(line.key, event.target.value)}
                        >
                          <option value="">Select product</option>
                          {lookups.products.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.code} — {item.name}
                            </option>
                          ))}
                        </Select>
                        {kind === 'receipt' ? (
                          <Input
                            className="mt-2"
                            type="date"
                            aria-label="Manufacturing date"
                            title="Manufacturing date (optional)"
                            value={line.mfgDate}
                            disabled={readOnly}
                            onChange={(event) => updateLine(line.key, { mfgDate: event.target.value })}
                          />
                        ) : null}
                      </TableCell>
                      {kind === 'receipt' ? (
                        <>
                          <TableCell>
                            <Input
                              value={line.batchNo}
                              disabled={readOnly}
                              placeholder="Batch"
                              onChange={(event) => updateLine(line.key, { batchNo: event.target.value })}
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="date"
                              value={line.expiryDate}
                              disabled={readOnly}
                              onChange={(event) => updateLine(line.key, { expiryDate: event.target.value })}
                            />
                          </TableCell>
                        </>
                      ) : null}
                      <TableCell>
                        <Input
                          type="number"
                          step="any"
                          min="0"
                          value={line.qty}
                          disabled={readOnly}
                          onChange={(event) => updateLine(line.key, { qty: event.target.value })}
                        />
                        {product ? <p className="mt-1 text-xs text-muted-foreground">{product.uom}</p> : null}
                      </TableCell>
                      {kind === 'receipt' ? (
                        <TableCell>
                          <Input
                            type="number"
                            step="any"
                            min="0"
                            value={line.qtyDamaged}
                            disabled={readOnly}
                            onChange={(event) => updateLine(line.key, { qtyDamaged: event.target.value })}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.unitCost}
                          disabled={readOnly}
                          onChange={(event) => updateLine(line.key, { unitCost: event.target.value })}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.taxRate}
                          disabled={readOnly}
                          onChange={(event) => updateLine(line.key, { taxRate: event.target.value })}
                        />
                      </TableCell>
                      <TableCell className="text-end tabular-nums">{formatMoney(lineTotal)}</TableCell>
                      {!readOnly ? (
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={lines.length <= 1}
                            onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                            aria-label="Remove line"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex justify-end">
            <dl className="grid w-full max-w-xs grid-cols-2 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="text-end tabular-nums">{formatMoney(totals.subtotal)}</dd>
              <dt className="text-muted-foreground">Tax</dt>
              <dd className="text-end tabular-nums">{formatMoney(totals.tax)}</dd>
              <dt className="text-muted-foreground">Freight</dt>
              <dd className="text-end tabular-nums">{formatMoney(Number(freightAmount) || 0)}</dd>
              <dt className="pt-2 font-medium">Total</dt>
              <dd className="pt-2 text-end font-semibold tabular-nums">{formatMoney(totals.total)}</dd>
            </dl>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        <Button asChild variant="outline" type="button">
          <Link href={cfg.backHref}>Back</Link>
        </Button>
        {!readOnly ? (
          <>
            <Button type="submit" variant="outline" disabled={Boolean(saving)}>
              <Save className="h-3.5 w-3.5" />
              {saving === 'draft' ? 'Saving…' : 'Save for later'}
            </Button>
            <Button
              type="button"
              disabled={Boolean(saving)}
              onClick={() => (id ? void onAction() : void save('action'))}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving === 'action' ? 'Saving…' : cfg.actionLabel}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
