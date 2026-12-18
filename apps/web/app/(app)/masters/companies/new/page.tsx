"use client";

import { MasterForm } from '@/components/master-form';
import { companyFields, companyDefaults } from '../fields';

export default function NewCompanyPage() {
  return (
    <MasterForm
      title="Add company"
      description="Add a company you distribute for."
      endpoint="/api/masters/companies"
      backHref="/masters/companies"
      fields={companyFields}
      defaults={companyDefaults}
      submitLabel="Create company"
    />
  );
}
