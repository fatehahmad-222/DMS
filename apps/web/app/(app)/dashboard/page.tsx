import type { DashboardSummary } from '@dms/shared';
import { formatDate, statusTone } from '@dms/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dms/ui';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  FileText,
  HandCoins,
  Package,
  Plus,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { MessageKey } from '@/lib/i18n';
import { getServerT } from '@/lib/server-preferences';
import { getSessionUser, serverApiGet } from '@/lib/server-session';

function badgeVariant(status: string) {
  const tone = statusTone(status);
  if (tone === 'danger') return 'destructive' as const;
  if (tone === 'default') return 'muted' as const;
  return tone;
}

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.isPlatformAdmin) redirect('/platform/tenants');

  const { t } = await getServerT();
  const currency = user.tenant?.currency ?? 'PKR';
  const response = await serverApiGet<DashboardSummary>('/api/dashboard/summary');
  if (!response) redirect('/login');
  const summary = response.data;

  const currencyFormat = new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  });
  const countFormat = new Intl.NumberFormat('en-PK');
  const money = (value: string | number) => currencyFormat.format(Number(value));

  const kpis = [
    {
      label: t('dashboard.salesToday'),
      value: money(summary.salesToday),
      icon: TrendingUp,
    },
    {
      label: t('dashboard.salesThisMonth'),
      value: money(summary.salesThisMonth),
      icon: BarChart3,
    },
    {
      label: t('dashboard.receivables'),
      value: money(summary.receivables),
      icon: HandCoins,
    },
    {
      label: t('dashboard.stockValue'),
      value: money(summary.stockValue),
      icon: Boxes,
    },
    {
      label: t('dashboard.retailers'),
      value: countFormat.format(summary.retailers),
      icon: Store,
    },
    {
      label: t('dashboard.products'),
      value: countFormat.format(summary.products),
      icon: Package,
    },
  ];

  const alerts = [
    {
      count: summary.overdueInvoices,
      message: t('dashboard.overdueHint', { count: summary.overdueInvoices }),
      href: '/sales/invoices',
    },
    {
      count: summary.draftInvoices,
      message: t('dashboard.draftHint', { count: summary.draftInvoices }),
      href: '/sales/invoices',
    },
    {
      count: summary.outOfStock,
      message: t('dashboard.outOfStockHint', { count: summary.outOfStock }),
      href: '/inventory/stock',
    },
  ].filter((alert) => alert.count > 0);

  const quickActions = [
    { label: t('dashboard.newInvoice'), href: '/sales/invoices/new', icon: FileText },
    { label: t('dashboard.newOrder'), href: '/sales/orders/new', icon: ClipboardList },
    { label: t('dashboard.recordCollection'), href: '/sales/collections/new', icon: Wallet },
    { label: t('dashboard.addRetailer'), href: '/masters/retailers/new', icon: Store },
    { label: t('dashboard.addProduct'), href: '/inventory/products/new', icon: Package },
    { label: t('dashboard.viewReports'), href: '/reports', icon: BarChart3 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{t('dashboard.title')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('dashboard.subtitle', { name: user.tenant?.name ?? '' })}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/reports">
            <BarChart3 />
            {t('dashboard.viewReports')}
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <CardDescription>{kpi.label}</CardDescription>
                <span className="rounded-md bg-primary/10 p-2 text-primary">
                  <Icon className="h-4 w-4" />
                </span>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold tracking-tight">{kpi.value}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('dashboard.recentInvoices')}</CardTitle>
            <CardDescription>{t('dashboard.subtitle', { name: user.tenant?.name ?? '' })}</CardDescription>
          </CardHeader>
          <CardContent>
            {summary.recentInvoices.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t('dashboard.noInvoices')}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('dashboard.invoiceNo')}</TableHead>
                    <TableHead>{t('dashboard.retailer')}</TableHead>
                    <TableHead>{t('dashboard.date')}</TableHead>
                    <TableHead className="text-end">{t('common.total')}</TableHead>
                    <TableHead className="text-end">{t('dashboard.balance')}</TableHead>
                    <TableHead>{t('common.status')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.recentInvoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-medium">
                        <Link className="hover:underline" href={`/sales/invoices/${invoice.id}`}>
                          {invoice.invoiceNo}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-[14rem] truncate">{invoice.retailerName}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(invoice.invoiceDate)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-end font-mono text-xs">
                        {money(invoice.total)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-end font-mono text-xs">
                        {money(invoice.balance)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={badgeVariant(invoice.status)}>
                          {t(`status.${invoice.status}` as MessageKey)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.alerts')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {alerts.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-4 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  {t('dashboard.allClear')}
                </div>
              ) : (
                alerts.map((alert) => (
                  <Link
                    key={alert.href + alert.message}
                    className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
                    href={alert.href}
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{alert.message}</span>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.quickActions')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Button asChild className="w-full justify-start" key={action.href} variant="outline">
                    <Link href={action.href}>
                      <Icon />
                      {action.label}
                    </Link>
                  </Button>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="rounded-md bg-primary/10 p-2 text-primary">
              <Store className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs text-muted-foreground">{t('dashboard.activeRetailers')}</p>
              <p className="text-lg font-semibold">{countFormat.format(summary.retailers)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="rounded-md bg-primary/10 p-2 text-primary">
              <Package className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs text-muted-foreground">{t('dashboard.catalog')}</p>
              <p className="text-lg font-semibold">{countFormat.format(summary.products)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="rounded-md bg-primary/10 p-2 text-primary">
              <Plus className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs text-muted-foreground">{t('dashboard.draftInvoices')}</p>
              <p className="text-lg font-semibold">{countFormat.format(summary.draftInvoices)}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
