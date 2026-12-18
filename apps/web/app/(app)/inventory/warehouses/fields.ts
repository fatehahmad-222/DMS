import type { MasterField } from '@/components/master-form';

export const warehouseFields: MasterField[] = [
  { name: 'code', label: 'Code', type: 'text', required: true },
  { name: 'name', label: 'Warehouse name', type: 'text', required: true, span: 2 },
  { name: 'branchId', label: 'Branch', type: 'select', optionsKey: 'branches', clearable: true },
  {
    name: 'type',
    label: 'Type',
    type: 'select',
    options: [
      { value: 'main', label: 'Main' },
      { value: 'secondary', label: 'Secondary' },
      { value: 'van', label: 'Van' },
      { value: 'quarantine', label: 'Quarantine' },
    ],
  },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
];

export const warehouseDefaults = {
  type: 'main',
  isActive: true,
};
