"use client";

import { MasterForm } from '@/components/master-form';
import { staffFields, staffDefaults } from '../fields';

export default function NewStaffPage() {
  return (
    <MasterForm
      title="Add staff"
      description="Add a team member."
      endpoint="/api/masters/staff"
      backHref="/masters/staff"
      fields={staffFields}
      defaults={staffDefaults}
      submitLabel="Create staff member"
    />
  );
}
