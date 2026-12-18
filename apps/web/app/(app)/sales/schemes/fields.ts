import type { MasterField } from '@/components/master-form';

const today = new Date().toISOString().slice(0, 10);

export const schemeFields: MasterField[] = [
  { name: 'code', label: 'Code', type: 'text', required: true },
  { name: 'name', label: 'Scheme name', type: 'text', required: true, span: 2 },
  { name: 'companyId', label: 'Company', type: 'select', optionsKey: 'companies', clearable: true },
  {
    name: 'schemeType',
    label: 'Scheme type',
    type: 'select',
    options: [
      { value: 'percent', label: 'Percent' },
      { value: 'flat', label: 'Flat' },
      { value: 'free_goods', label: 'Free goods' },
      { value: 'slab', label: 'Slab' },
      { value: 'bundle', label: 'Bundle' },
      { value: 'invoice', label: 'Invoice' },
      { value: 'trade', label: 'Trade' },
      { value: 'cash', label: 'Cash' },
      { value: 'mix', label: 'Mix' },
      { value: 'cumulative', label: 'Cumulative' },
      { value: 'launch', label: 'Launch' },
      { value: 'rebate', label: 'Rebate' },
    ],
  },
  {
    name: 'fundingSource',
    label: 'Funding source',
    type: 'select',
    options: [
      { value: 'company', label: 'Company' },
      { value: 'shared', label: 'Shared' },
      { value: 'distributor', label: 'Distributor' },
    ],
  },
  { name: 'companySharePct', label: 'Company share %', type: 'number', step: '0.01' },
  { name: 'priority', label: 'Priority', type: 'number', step: '1' },
  { name: 'startDate', label: 'Start date', type: 'date', required: true },
  { name: 'endDate', label: 'End date', type: 'date' },
  { name: 'budgetAmount', label: 'Budget', type: 'number', step: '0.01' },
  {
    name: 'status',
    label: 'Status',
    type: 'select',
    options: [
      { value: 'draft', label: 'Draft' },
      { value: 'active', label: 'Active' },
      { value: 'paused', label: 'Paused' },
      { value: 'ended', label: 'Ended' },
    ],
  },
  { name: 'stackable', label: 'Stackable', type: 'checkbox' },
  { name: 'applyDiscount', label: 'Apply discount', type: 'checkbox' },
  { name: 'description', label: 'Description', type: 'text', span: 3 },
];

export const schemeDefaults = {
  schemeType: 'percent',
  fundingSource: 'distributor',
  companySharePct: 100,
  priority: 100,
  startDate: today,
  status: 'draft',
  stackable: true,
  applyDiscount: true,
};
