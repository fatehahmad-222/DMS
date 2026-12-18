"use client";

import { useParams } from 'next/navigation';
import { MasterForm } from '@/components/master-form';
import { companyFields, companyDefaults } from '../fields';

export default function EditCompanyPage() {
  const params = useParams<{ id: string }>();
  return (
    <MasterForm
      id={params?.id}
      title="Edit company"
      description="Update company details."
      endpoint="/api/masters/companies"
      backHref="/masters/companies"
      fields={companyFields}
      defaults={companyDefaults}
      submitLabel="Save changes"
    />
  );
}
