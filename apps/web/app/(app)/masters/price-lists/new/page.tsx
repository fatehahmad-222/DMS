"use client";

import { MasterForm } from '@/components/master-form';
import { priceListFields, priceListDefaults } from '../fields';

export default function NewPriceListPage() {
  return (
    <MasterForm
      title="Add price list"
      description="Create a price list header."
      endpoint="/api/masters/price-lists"
      backHref="/masters/price-lists"
      fields={priceListFields}
      defaults={priceListDefaults}
      submitLabel="Create price list"
    />
  );
}
