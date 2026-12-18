import type { MasterField } from '@/components/master-form';

export const companyFields: MasterField[] = [
  { name: 'code', label: 'Code', type: 'text', required: true },
  { name: 'name', label: 'Company name', type: 'text', required: true, span: 2 },
  { name: 'shortName', label: 'Short name', type: 'text' },
  { name: 'contactPerson', label: 'Contact person', type: 'text' },
  { name: 'phone', label: 'Phone', type: 'text' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'ntn', label: 'NTN', type: 'text' },
  { name: 'strn', label: 'STRN', type: 'text' },
  { name: 'city', label: 'City', type: 'text' },
  { name: 'territory', label: 'Territory', type: 'text' },
  { name: 'address', label: 'Address', type: 'text', span: 2 },
  { name: 'paymentTermsDays', label: 'Credit days', type: 'number', step: '1' },
  { name: 'claimDeadlineDays', label: 'Claim deadline (days)', type: 'number', step: '1' },
  { name: 'creditLimitGiven', label: 'Credit limit', type: 'number', step: '0.01' },
  {
    name: 'status',
    label: 'Status',
    type: 'select',
    options: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
    ],
  },
];

export const companyDefaults = {
  status: 'active',
  paymentTermsDays: 0,
  claimDeadlineDays: 30,
  creditLimitGiven: 0,
};
