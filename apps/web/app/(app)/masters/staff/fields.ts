import type { MasterField } from '@/components/master-form';

export const staffFields: MasterField[] = [
  { name: 'code', label: 'Code', type: 'text', required: true },
  { name: 'fullName', label: 'Full name', type: 'text', required: true, span: 2 },
  { name: 'designation', label: 'Designation', type: 'text' },
  {
    name: 'roleType',
    label: 'Role',
    type: 'select',
    options: [
      { value: 'manager', label: 'Manager' },
      { value: 'supervisor', label: 'Supervisor' },
      { value: 'order_booker', label: 'Order booker' },
      { value: 'van_salesman', label: 'Van salesman' },
      { value: 'delivery_man', label: 'Delivery man' },
      { value: 'recovery_officer', label: 'Recovery officer' },
      { value: 'accountant', label: 'Accountant' },
      { value: 'store_keeper', label: 'Store keeper' },
      { value: 'other', label: 'Other' },
    ],
  },
  { name: 'phone', label: 'Phone', type: 'text' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'branchId', label: 'Branch', type: 'select', optionsKey: 'branches', clearable: true },
  { name: 'joinDate', label: 'Join date', type: 'date' },
  { name: 'address', label: 'Address', type: 'text', span: 2 },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
];

export const staffDefaults = {
  roleType: 'order_booker',
  isActive: true,
};
