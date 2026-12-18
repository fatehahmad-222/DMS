"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { staffFields, staffDefaults } from '../fields';

export default function EditStaffPage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit staff"
      description="Update staff details."
      endpoint="/api/masters/staff"
      backHref="/masters/staff"
      fields={staffFields}
      defaults={staffDefaults}
      submitLabel="Save changes"
    />
  );
}
