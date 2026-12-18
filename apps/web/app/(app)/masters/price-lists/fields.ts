import type { MasterField } from '@/components/master-form';

const today = new Date().toISOString().slice(0, 10);

export const priceListFields: MasterField[] = [
  { name: 'code', label: 'Code', type: 'text', required: true },
  { name: 'name', label: 'Price list name', type: 'text', required: true, span: 2 },
  { name: 'companyId', label: 'Company', type: 'select', optionsKey: 'companies', clearable: true },
  {
    name: 'outletClass',
    label: 'Outlet class',
    type: 'select',
    clearable: true,
    options: [
      { value: 'A', label: 'A' },
      { value: 'B', label: 'B' },
      { value: 'C', label: 'C' },
    ],
  },
  { name: 'validFrom', label: 'Valid from', type: 'date', required: true },
  { name: 'validTo', label: 'Valid to', type: 'date' },
  { name: 'version', label: 'Version', type: 'number', step: '1', required: true },
  {
    name: 'status',
    label: 'Status',
    type: 'select',
    options: [
      { value: 'draft', label: 'Draft' },
      { value: 'active', label: 'Active' },
      { value: 'expired', label: 'Expired' },
    ],
  },
];

export const priceListDefaults = {
  validFrom: today,
  version: 1,
  status: 'active',
};
