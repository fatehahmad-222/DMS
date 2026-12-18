"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { warehouseFields, warehouseDefaults } from '../fields';

export default function EditWarehousePage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit warehouse"
      description="Update warehouse details."
      endpoint="/api/masters/warehouses"
      backHref="/inventory/warehouses"
      fields={warehouseFields}
      defaults={warehouseDefaults}
      submitLabel="Save changes"
    />
  );
}
