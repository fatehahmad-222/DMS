"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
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
import { ArrowLeft, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@dms/shared';

interface Movement {
  id: string;
  movementType: string;
  qtyBase: number;
  unitCost: number;
  value: number;
  movementDate: string;
  refType: string;
  notes: string;
  createdAt: string;
}

interface StockDetail {
  productId: string;
  productCode: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  branchId: string | null;
  branchName: string;
  qty: number;
  reservedQty: number;
  available: number;
  avgCost: number;
  stockValue: number;
  movements: Movement[];
}

interface Option {
  id: string;
  name: string;
  code?: string;
}

export default function StockDetailPage() {
  const params = useParams<{ productId: string; warehouseId: string }>();
  const { productId, warehouseId } = params ?? {};
  const [detail, setDetail] = useState<StockDetail | null>(null);
  const [branches, setBranches] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [branchId, setBranchId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('adjustment');
  const [qtyDelta, setQtyDelta] = useState('1');
  const [unitCost, setUnitCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);

  useEffect(() => {
    if (!productId || !warehouseId) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<StockDetail>(`/api/inventory/stock/${productId}/${warehouseId}`),
      apiFetch<Option[]>('/api/masters/branches?pageSize=50').catch(() => []),
    ])
      .then(([stock, branchList]) => {
        if (!active) return;
        setDetail(stock);
        setBranches(branchList ?? []);
        setBranchId(stock?.branchId ?? branchList?.[0]?.id ?? '');
        setUnitCost(String(stock?.avgCost ?? 0));
      })
      .catch((e: any) => {
        if (active) setError(e?.message ?? 'Could not load stock details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId, warehouseId]);

  const saveAdjustment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail) return;
    const delta = Number(qtyDelta);
    if (!branchId) {
      toast.error('Select a branch');
      return;
    }
    if (!Number.isFinite(delta) || delta === 0) {
      toast.error('Enter a quantity change other than zero');
      return;
    }
    setSaving(true);
    setCreatedId(null);
    try {
      const res = await apiFetch<{ id: string; adjustmentNo: string }>('/api/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          warehouseId: detail.warehouseId,
          adjustmentDate: new Date().toISOString().slice(0, 10),
          adjustmentType,
          notes: notes.trim() || null,
          lines: [{ productId: detail.productId, qtyDelta: delta, unitCost: Number(unitCost) || 0 }],
        }),
      });
      setCreatedId(res.id);
      setNotes('');
      setQtyDelta('1');
      toast.success(`Adjustment ${res.adjustmentNo} saved`);
      const updated = await apiFetch<StockDetail>(`/api/inventory/stock/${productId}/${warehouseId}`);
      setDetail(updated);
    } catch (e: any) {
      toast.error(e?.message ?? 'Failed to save adjustment');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="py-20 text-center text-sm text-muted-foreground">Loading…</p>;
  if (error || !detail) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-sm text-destructive">{error ?? 'Stock not found.'}</p>
        <Button asChild variant="outline">
          <Link href="/inventory/stock">Back to stock</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
          <Link href="/inventory/stock">
            <ArrowLeft className="h-4 w-4" />
            Stock on hand
          </Link>
        </Button>
        <h2 className="text-2xl font-semibold tracking-tight">{detail.productName}</h2>
        <p className="text-sm text-muted-foreground">
          {detail.productCode} · {detail.warehouseName} · {detail.branchName}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">On hand</p><p className="font-medium">{detail.qty}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Reserved</p><p className="font-medium">{detail.reservedQty}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Available</p><p className="font-medium">{detail.available}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Avg cost</p><p className="font-medium">{formatMoney(detail.avgCost)}</p></CardContent></Card>
        <Card><CardContent className="pt-6"><p className="text-xs text-muted-foreground">Value</p><p className="font-medium">{formatMoney(detail.stockValue)}</p></CardContent></Card>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href={`/inventory/products/${detail.productId}`}>Edit product details</Link>
        </Button>
        {createdId ? (
          <Button asChild variant="outline">
            <Link href={`/inventory/adjustments/${createdId}`}>View saved adjustment</Link>
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Adjust stock</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveAdjustment} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>Branch</Label>
              <Select value={branchId} onChange={(event) => setBranchId(event.target.value)}>
                <option value="">Select branch</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.code ? b.code + ' - ' : ''}{b.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Reason</Label>
              <Select value={adjustmentType} onChange={(event) => setAdjustmentType(event.target.value)}>
                <option value="adjustment">Adjustment</option>
                <option value="opening">Opening stock</option>
                <option value="damage">Damage</option>
                <option value="expiry">Expiry</option>
              </Select>
            </div>
            <div>
              <Label>Quantity change (+ / -)</Label>
              <Input type="number" step="0.0001" value={qtyDelta} onChange={(event) => setQtyDelta(event.target.value)} />
            </div>
            <div>
              <Label>Unit cost</Label>
              <Input type="number" step="0.0001" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label>Notes</Label>
              <Input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={saving}>
                {saving ? <Save className="h-3.5 w-3.5" /> : null}
                {saving ? 'Saving…' : 'Save adjustment'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent stock movements</CardTitle>
        </CardHeader>
        <CardContent>
          {detail.movements.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No movements recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-end">Qty</TableHead>
                    <TableHead className="text-end">Unit cost</TableHead>
                    <TableHead className="text-end">Value</TableHead>
                    <TableHead>Reference</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.movements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>{String(m.movementDate).slice(0, 10)}</TableCell>
                      <TableCell>{m.movementType.replace(/_/g, ' ')}</TableCell>
                      <TableCell className="text-end tabular-nums">{m.qtyBase}</TableCell>
                      <TableCell className="text-end tabular-nums">{formatMoney(m.unitCost)}</TableCell>
                      <TableCell className="text-end tabular-nums">{formatMoney(m.value)}</TableCell>
                      <TableCell className="text-muted-foreground">{m.refType}{m.notes ? ` · ${m.notes}` : ''}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
