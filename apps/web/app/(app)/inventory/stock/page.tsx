"use client";

import { useEffect, useState } from 'react';
import { cn } from '@dms/ui';
import { ResourceList, type ListColumn } from '@/components/resource-list';

const stockColumns: ListColumn[] = [
  { key: 'productCode', label: 'Code', format: 'mono' },
  { key: 'productName', label: 'Product' },
  { key: 'warehouseName', label: 'Warehouse' },
  { key: 'qty', label: 'On hand', align: 'end', format: 'number' },
  { key: 'reservedQty', label: 'Reserved', align: 'end', format: 'number' },
  { key: 'available', label: 'Available', align: 'end', format: 'number' },
  { key: 'avgCost', label: 'Avg cost', align: 'end', format: 'money' },
  { key: 'stockValue', label: 'Value', align: 'end', format: 'money' },
];

const supplierColumns: ListColumn[] = [
  { key: 'code', label: 'Code', format: 'mono' },
  { key: 'name', label: 'Supplier' },
  { key: 'contactPerson', label: 'Contact' },
  { key: 'phone', label: 'Phone' },
  { key: 'paymentTermsDays', label: 'Credit days', align: 'end', format: 'number' },
  { key: 'balance', label: 'Balance', align: 'end', format: 'money' },
  { key: 'status', label: 'Status', format: 'badge' },
];

export default function StockPage() {
  const [tab, setTab] = useState<'stock' | 'suppliers'>('stock');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'suppliers') {
      setTab('suppliers');
    }
  }, []);

  const tabClass = (active: boolean) =>
    cn(
      'rounded-t-md border-b-2 px-4 py-2 text-sm font-medium transition-colors',
      active
        ? 'border-primary text-primary'
        : 'border-transparent text-muted-foreground hover:text-foreground',
    );

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-border" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stock'}
          className={tabClass(tab === 'stock')}
          onClick={() => setTab('stock')}
        >
          Stock on hand
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'suppliers'}
          className={tabClass(tab === 'suppliers')}
          onClick={() => setTab('suppliers')}
        >
          Suppliers
        </button>
      </div>

      {tab === 'stock' ? (
        <ResourceList
          title="Stock on hand"
          noun="stock row"
          endpoint="/api/lists/stock"
          columns={stockColumns}
          searchPlaceholder="Search product code, name or warehouse"
          rowHref={(row) =>
            row.productId && row.warehouseId
              ? `/inventory/stock/${row.productId}/${row.warehouseId}`
              : null
          }
        />
      ) : (
        <ResourceList
          title="Suppliers"
          noun="supplier"
          endpoint="/api/lists/suppliers"
          columns={supplierColumns}
          searchPlaceholder="Search code or supplier name"
          addHref="/masters/suppliers/new"
          addLabel="Add supplier"
          rowHref={(row) => (row.id ? `/masters/suppliers/${row.id}` : null)}
        />
      )}
    </div>
  );
}
