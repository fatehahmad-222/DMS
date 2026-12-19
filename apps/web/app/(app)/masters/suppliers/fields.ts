import type { MasterField } from '@/components/master-form';

export const supplierFields: MasterField[] = [
  { name: 'code', label: 'Code', type: 'text', required: true },
  { name: 'name', label: 'Supplier name', type: 'text', required: true, span: 2 },
  { name: 'contactPerson', label: 'Contact person', type: 'text' },
  { name: 'phone', label: 'Phone', type: 'text' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'ntn', label: 'NTN', type: 'text' },
  { name: 'address', label: 'Address', type: 'text', span: 2 },
  { name: 'paymentTermsDays', label: 'Credit days', type: 'number', step: '1' },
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

export const supplierDefaults = {
  status: 'active',
  paymentTermsDays: 0,
};
