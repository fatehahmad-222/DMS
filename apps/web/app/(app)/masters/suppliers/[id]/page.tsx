"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { supplierFields, supplierDefaults } from '../fields';

export default function EditSupplierPage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit supplier"
      description="Update supplier details."
      endpoint="/api/masters/suppliers"
      backHref="/inventory/stock?tab=suppliers"
      fields={supplierFields}
      defaults={supplierDefaults}
      submitLabel="Save changes"
    />
  );
}
