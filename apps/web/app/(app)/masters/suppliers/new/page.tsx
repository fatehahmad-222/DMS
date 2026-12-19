"use client";

import { MasterForm } from '@/components/master-form';
import { supplierFields, supplierDefaults } from '../fields';

export default function NewSupplierPage() {
  return (
    <MasterForm
      title="Add supplier"
      description="Add a supplier you buy stock from."
      endpoint="/api/masters/suppliers"
      backHref="/masters/suppliers"
      fields={supplierFields}
      defaults={supplierDefaults}
      submitLabel="Create supplier"
    />
  );
}
