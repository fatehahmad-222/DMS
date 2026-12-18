"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { targetFields, targetDefaults } from '../fields';

export default function EditTargetPage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit target"
      description="Update target details."
      endpoint="/api/masters/targets"
      backHref="/targets"
      fields={targetFields}
      defaults={targetDefaults}
      submitLabel="Save changes"
    />
  );
}
