"use client";

import { MasterForm } from '@/components/master-form';
import { schemeFields, schemeDefaults } from '../fields';

export default function NewSchemePage() {
  return (
    <MasterForm
      title="Add scheme"
      description="Create a trade scheme."
      endpoint="/api/masters/schemes"
      backHref="/sales/schemes"
      fields={schemeFields}
      defaults={schemeDefaults}
      submitLabel="Create scheme"
    />
  );
}
