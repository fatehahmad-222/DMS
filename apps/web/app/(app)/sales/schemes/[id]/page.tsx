"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { schemeFields, schemeDefaults } from '../fields';

export default function EditSchemePage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit scheme"
      description="Update scheme details."
      endpoint="/api/masters/schemes"
      backHref="/sales/schemes"
      fields={schemeFields}
      defaults={schemeDefaults}
      submitLabel="Save changes"
    />
  );
}
