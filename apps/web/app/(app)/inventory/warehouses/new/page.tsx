"use client";

import { MasterForm } from '@/components/master-form';
import { warehouseFields, warehouseDefaults } from '../fields';

export default function NewWarehousePage() {
  return (
    <MasterForm
      title="Add warehouse"
      description="Add a stock location."
      endpoint="/api/masters/warehouses"
      backHref="/inventory/warehouses"
      fields={warehouseFields}
      defaults={warehouseDefaults}
      submitLabel="Create warehouse"
    />
  );
}
