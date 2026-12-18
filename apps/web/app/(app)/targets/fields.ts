import type { MasterField } from '@/components/master-form';

const today = new Date().toISOString().slice(0, 10);

export const targetFields: MasterField[] = [
  { name: 'name', label: 'Target name', type: 'text', required: true, span: 2 },
  { name: 'periodStart', label: 'Period from', type: 'date', required: true },
  { name: 'periodEnd', label: 'Period to', type: 'date', required: true },
  {
    name: 'scopeType',
    label: 'Scope',
    type: 'select',
    options: [
      { value: 'overall', label: 'Overall' },
      { value: 'company', label: 'Company' },
      { value: 'brand', label: 'Brand' },
      { value: 'product', label: 'Product' },
      { value: 'salesman', label: 'Salesman' },
      { value: 'team', label: 'Team' },
    ],
  },
  {
    name: 'targetType',
    label: 'Target type',
    type: 'select',
    options: [
      { value: 'value', label: 'Value' },
      { value: 'volume', label: 'Volume' },
      { value: 'lines', label: 'Lines' },
      { value: 'new_outlets', label: 'New outlets' },
      { value: 'collections', label: 'Collections' },
      { value: 'strike_rate', label: 'Strike rate' },
    ],
  },
  { name: 'targetValue', label: 'Target value', type: 'number', step: '0.01', required: true },
  { name: 'notes', label: 'Notes', type: 'text', span: 3 },
];

export const targetDefaults = {
  periodStart: today,
  periodEnd: today,
  scopeType: 'overall',
  targetType: 'value',
  targetValue: 0,
};
