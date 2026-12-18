"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { priceListFields, priceListDefaults } from '../fields';

export default function EditPriceListPage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit price list"
      description="Update price list details."
      endpoint="/api/masters/price-lists"
      backHref="/masters/price-lists"
      fields={priceListFields}
      defaults={priceListDefaults}
      submitLabel="Save changes"
    />
  );
}
