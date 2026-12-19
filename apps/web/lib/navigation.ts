import type { AuthUser } from '@dms/shared';
import { hasPermission } from '@dms/shared';
import {
  Banknote,
  BarChart3,
  BookOpen,
  Boxes,
  Building,
  Building2,
  CheckCheck,
  ClipboardList,
  CreditCard,
  FileText,
  HandCoins,
  LayoutDashboard,
  LifeBuoy,
  Package,
  PackageCheck,
  Percent,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Tags,
  Target,
  Truck,
  Undo2,
  Users,
  Wallet,
  Warehouse,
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
      { href: '/sales/orders', labelKey: 'nav.orders', icon: ClipboardList, permission: 'sale:view' },
      { href: '/sales/invoices', labelKey: 'nav.invoices', icon: FileText, permission: 'sale:view' },
      { href: '/sales/returns', labelKey: 'nav.returns', icon: Undo2, permission: 'sale:view' },
      { href: '/sales/collections', labelKey: 'nav.collections', icon: Wallet, permission: 'collection:view' },
      { href: '/sales/schemes', labelKey: 'nav.schemes', icon: Percent, permission: 'scheme:view' },
    ],
  },
  {
    labelKey: 'nav.purchasing',
    items: [
      { href: '/purchases/orders', labelKey: 'nav.purchaseOrders', icon: ShoppingCart, permission: 'purchase:view' },
      { href: '/purchases/receipts', labelKey: 'nav.goodsReceipts', icon: PackageCheck, permission: 'purchase:view' },
      { href: '/purchases/invoices', labelKey: 'nav.purchaseInvoices', icon: FileText, permission: 'purchase:view' },
    ],
  },
  {
    labelKey: 'nav.inventory',
    items: [
      { href: '/inventory/products', labelKey: 'nav.products', icon: Package, permission: 'product:view' },
      { href: '/inventory/stock', labelKey: 'nav.stock', icon: Boxes, permission: 'inventory:view' },
      { href: '/inventory/warehouses', labelKey: 'nav.warehouses', icon: Warehouse, permission: 'warehouse:view' },
      {
        href: '/inventory/adjustments',
        labelKey: 'nav.adjustments',
        icon: SlidersHorizontal,
        permission: 'inventory:manage',
      },
    ],
  },
  {
    labelKey: 'nav.finance',
    items: [
      { href: '/finance/receivables', labelKey: 'nav.receivables', icon: HandCoins, permission: 'collection:view' },
      { href: '/finance/payables', labelKey: 'nav.payables', icon: Banknote, permission: 'accounting:view' },
      { href: '/finance/journal', labelKey: 'nav.journal', icon: BookOpen, permission: 'accounting:view' },
      { href: '/finance/claims', labelKey: 'nav.claims', icon: ScrollText, permission: 'claim:view' },
    ],
  },
  {
    labelKey: 'nav.masterData',
    items: [
      { href: '/masters/companies', labelKey: 'nav.companies', icon: Building2, permission: 'company:view' },
      { href: '/masters/retailers', labelKey: 'nav.retailers', icon: Store, permission: 'retailer:view' },
      { href: '/masters/suppliers', labelKey: 'nav.suppliers', icon: Truck, permission: 'supplier:view' },
      { href: '/masters/staff', labelKey: 'nav.staff', icon: Users, permission: 'staff:view' },
      { href: '/masters/price-lists', labelKey: 'nav.priceLists', icon: Tags, permission: 'product:view' },
    ],
  },
  {
    labelKey: 'nav.insights',
    items: [
      { href: '/reports', labelKey: 'nav.reports', icon: BarChart3, permission: 'report:view' },
      { href: '/targets', labelKey: 'nav.targets', icon: Target, permission: 'target:view' },
    ],
  },
  {
    labelKey: 'nav.settings',
    items: [
      { href: '/settings/organization', labelKey: 'nav.organization', icon: Building, permission: 'settings:view' },
      { href: '/settings/users', labelKey: 'nav.users', icon: ShieldCheck, permission: 'user:view' },
      { href: '/settings/approvals', labelKey: 'nav.approvals', icon: CheckCheck, permission: 'approval:act' },
      { href: '/settings/audit', labelKey: 'nav.audit', icon: ScrollText, permission: 'audit:view' },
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
