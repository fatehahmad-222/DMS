import type { AuthUser } from '@dms/shared';
import { hasPermission } from '@dms/shared';
import {
  BarChart3,
  Boxes,
  Building,
  Building2,
  CreditCard,
  ClipboardList,
  FileText,
  HandCoins,
  LayoutDashboard,
  LifeBuoy,
  Package,
  ShoppingCart,
  Store,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { MessageKey } from './i18n';

export interface NavItem {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  permission?: string;
}

export interface NavGroup {
  labelKey: MessageKey;
  items: NavItem[];
}

const tenantGroups: NavGroup[] = [
  {
    labelKey: 'nav.overview',
    items: [{ href: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard:view' }],
  },
  {
    labelKey: 'nav.sales',
    items: [
      { href: '/sales/invoices', labelKey: 'nav.invoices', icon: FileText, permission: 'sale:view' },
      { href: '/sales/collections', labelKey: 'nav.collections', icon: Wallet, permission: 'collection:view' },
      { href: '/masters/retailers', labelKey: 'nav.retailers', icon: Store, permission: 'retailer:view' },
    ],
  },
  {
    labelKey: 'nav.inventory',
    items: [
      { href: '/inventory/products', labelKey: 'nav.products', icon: Package, permission: 'product:view' },
      { href: '/masters/companies', labelKey: 'nav.companies', icon: Building2, permission: 'company:view' },
      { href: '/inventory/stock', labelKey: 'nav.stock', icon: Boxes, permission: 'inventory:view' },
      { href: '/purchases/invoices', labelKey: 'nav.purchaseInvoices', icon: ShoppingCart, permission: 'purchase:view' },
    ],
  },
  {
    labelKey: 'nav.finance',
    items: [
      { href: '/finance/receivables', labelKey: 'nav.receivables', icon: HandCoins, permission: 'collection:view' },
      { href: '/finance/payables', labelKey: 'nav.payables', icon: Wallet, permission: 'accounting:view' },
    ],
  },
  {
    labelKey: 'nav.insights',
    items: [{ href: '/reports', labelKey: 'nav.reports', icon: BarChart3, permission: 'report:view' }],
  },
  {
    labelKey: 'nav.settings',
    items: [
      { href: '/settings/organization', labelKey: 'nav.organization', icon: Building, permission: 'settings:view' },
    ],
  },
];

const platformGroups: NavGroup[] = [
  {
    labelKey: 'nav.platform',
    items: [
      { href: '/platform/tenants', labelKey: 'nav.tenants', icon: Building2, permission: 'platform:manage' },
      { href: '/platform/plans', labelKey: 'nav.plans', icon: CreditCard, permission: 'platform:manage' },
      { href: '/platform/support', labelKey: 'nav.support', icon: LifeBuoy, permission: 'platform:manage' },
    ],
  },
];

const retailerGroups: NavGroup[] = [
  {
    labelKey: 'nav.portal',
    items: [
      { href: '/portal/orders', labelKey: 'nav.portalOrders', icon: ClipboardList, permission: 'portal:order' },
      { href: '/portal/catalog', labelKey: 'nav.portalCatalog', icon: Package, permission: 'portal:order' },
    ],
  },
];

export function buildNavigation(user: AuthUser): NavGroup[] {
  if (user.isPlatformAdmin) return platformGroups;

  // Portal users are linked to a retailer or hold only the retailer role.
  // Checking `portal:order` alone misclassified the owner, who has every
  // permission, into the retailer portal menu.
  const isRetailer =
    Boolean(user.retailerId) ||
    (user.roles.length > 0 && user.roles.every((role) => role.code === 'retailer'));
  const groups = isRetailer ? retailerGroups : tenantGroups;

  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || hasPermission(user.permissions, item.permission),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function flattenNavigation(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((group) => group.items);
}

export function findNavItem(groups: NavGroup[], href: string): NavItem | undefined {
  const items = flattenNavigation(groups);
  const exact = items.find((item) => item.href === href);
  if (exact) return exact;
  return [...items]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => href === item.href || href.startsWith(`${item.href}/`));
}
