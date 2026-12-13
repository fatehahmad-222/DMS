export const PERMISSIONS = [
  'dashboard:view',
  'company:view',
  'company:manage',
  'product:view',
  'product:manage',
  'product:cost_view',
  'retailer:view',
  'retailer:manage',
  'route:view',
  'route:manage',
  'staff:view',
  'staff:manage',
  'supplier:view',
  'supplier:manage',
  'warehouse:view',
  'warehouse:manage',
  'purchase:view',
  'purchase:manage',
  'inventory:view',
  'inventory:manage',
  'sale:view',
  'sale:manage',
  'sale:post',
  'sale:price_override',
  'sale:approve',
  'scheme:view',
  'scheme:manage',
  'collection:view',
  'collection:manage',
  'collection:approve',
  'claim:view',
  'claim:manage',
  'claim:settle',
  'target:view',
  'target:manage',
  'accounting:view',
  'accounting:manage',
  'accounting:close',
  'report:view',
  'report:export',
  'approval:act',
  'settings:view',
  'settings:manage',
  'user:view',
  'user:manage',
  'audit:view',
  'import:manage',
  'platform:manage',
  'portal:order',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  gm: 'General Manager',
  accountant: 'Accountant',
  store_keeper: 'Store Keeper',
  billing_operator: 'Billing Operator',
  sales_supervisor: 'Sales Supervisor',
  order_booker: 'Order Booker',
  van_salesman: 'Van Salesman',
  delivery_man: 'Delivery Man',
  recovery_officer: 'Recovery Officer',
  auditor: 'Auditor',
  retailer: 'Retailer Portal',
};

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  owner: [...PERMISSIONS],
  gm: PERMISSIONS.filter((p) => p !== 'platform:manage') as Permission[],
  accountant: [
    'dashboard:view','company:view','product:view','product:cost_view','retailer:view','supplier:view',
    'purchase:view','sale:view','collection:view','collection:manage','collection:approve','claim:view',
    'claim:manage','accounting:view','accounting:manage','report:view','report:export','approval:act',
    'audit:view','target:view','settings:view','scheme:view','user:view','inventory:view',
  ],
  store_keeper: [
    'dashboard:view','company:view','product:view','supplier:view','warehouse:view','warehouse:manage',
    'purchase:view','purchase:manage','inventory:view','inventory:manage','report:view','approval:act',
    'settings:view','import:manage',
  ],
  billing_operator: [
    'dashboard:view','retailer:view','product:view','sale:view','sale:manage','sale:post','scheme:view',
    'collection:view','collection:manage','inventory:view','report:view','settings:view',
  ],
  sales_supervisor: [
    'dashboard:view','company:view','product:view','product:cost_view','retailer:view','retailer:manage',
    'route:view','route:manage','staff:view','sale:view','sale:manage','sale:post','sale:approve',
    'sale:price_override','scheme:view','scheme:manage','collection:view','collection:manage',
    'target:view','target:manage','report:view','report:export','approval:act','claim:view',
    'settings:view','user:view','import:manage','purchase:view','inventory:view',
  ],
  order_booker: [
    'dashboard:view','retailer:view','retailer:manage','product:view','route:view','sale:view',
    'sale:manage','scheme:view','collection:view','collection:manage','target:view','report:view',
    'inventory:view','settings:view',
  ],
  van_salesman: [
    'dashboard:view','retailer:view','retailer:manage','product:view','route:view','sale:view',
    'sale:manage','sale:post','scheme:view','collection:view','collection:manage','target:view',
    'report:view','inventory:view','settings:view',
  ],
  delivery_man: ['dashboard:view','sale:view','route:view','inventory:view','settings:view'],
  recovery_officer: [
    'dashboard:view','retailer:view','sale:view','collection:view','collection:manage',
    'target:view','report:view','settings:view',
  ],
  auditor: PERMISSIONS.filter((p) => p.endsWith(':view') || p === 'report:export' || p === 'audit:view') as Permission[],
  retailer: ['portal:order'],
};

export function expandPermissions(values: string[] | null | undefined): Set<string> {
  const result = new Set<string>();
  for (const value of values ?? []) {
    if (value.endsWith(':*')) {
      const module = value.slice(0, -1);
      for (const permission of PERMISSIONS) {
        if (permission.startsWith(module)) result.add(permission);
      }
    } else {
      result.add(value);
    }
  }
  return result;
}

export function hasPermission(granted: Iterable<string>, required: string): boolean {
  const set = granted instanceof Set ? granted : new Set(granted);
  if (set.has('*') || set.has(required)) return true;
  const module = required.split(':')[0];
  return set.has(`${module}:*`);
}

export function canAny(granted: Iterable<string>, required: string[]): boolean {
  const set = granted instanceof Set ? granted : new Set(granted);
  return required.some((permission) => hasPermission(set, permission));
}

export function canSeeCost(permissions: Iterable<string>): boolean {
  return hasPermission(permissions, 'product:cost_view');
}

export function isPlatformAdmin(permissions: Iterable<string>): boolean {
  return hasPermission(permissions, 'platform:manage');
}

export function permissionLabel(code: string): string {
  return code
    .split(':')
    .map((part) => part.replace(/_/g, ' '))
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' · ');
}
