"use client";

import { MasterForm } from '@/components/master-form';
import { targetFields, targetDefaults } from '../fields';

export default function NewTargetPage() {
  return (
    <MasterForm
      title="Add target"
      description="Set a sales target."
      endpoint="/api/masters/targets"
      backHref="/targets"
      fields={targetFields}
      defaults={targetDefaults}
      submitLabel="Create target"
    />
  );
}
