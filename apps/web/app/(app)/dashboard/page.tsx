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
  CheckCircle2,
  FileText,
  HandCoins,
  Package,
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
      href: '/sales/invoices',
    },
    {
      label: t('dashboard.salesThisMonth'),
      value: money(summary.salesThisMonth),
      icon: BarChart3,
      href: '/reports',
    },
    {
      label: t('dashboard.receivables'),
      value: money(summary.receivables),
      icon: HandCoins,
      href: '/finance/receivables',
    },
    {
      label: t('dashboard.outOfStock'),
      value: countFormat.format(summary.outOfStock),
      icon: Package,
      href: '/inventory/stock',
    },
  ];

  const alerts = [
    {
      count: summary.overdueInvoices,
      message: t('dashboard.overdueHint', { count: summary.overdueInvoices }),
      href: '/finance/receivables',
    },
    {
      count: summary.outOfStock,
      message: t('dashboard.outOfStockHint', { count: summary.outOfStock }),
      href: '/inventory/stock',
    },
  ].filter((alert) => alert.count > 0);

  const quickActions = [
    { label: t('dashboard.newInvoice'), href: '/sales/invoices/new', icon: FileText },
    { label: t('dashboard.recordCollection'), href: '/sales/collections/new', icon: Wallet },
    { label: t('dashboard.addRetailer'), href: '/masters/retailers/new', icon: Store },
    { label: t('dashboard.addProduct'), href: '/inventory/products/new', icon: Package },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{t('dashboard.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('dashboard.subtitle')}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Button asChild className="h-auto justify-start gap-3 px-4 py-4 text-left" key={action.href} size="lg">
              <Link href={action.href}>
                <span className="rounded-md bg-primary/10 p-2 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="font-semibold">{action.label}</span>
              </Link>
            </Button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link key={kpi.label} href={kpi.href} className="block">
              <Card className="transition-colors hover:bg-accent/40">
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
            </Link>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('dashboard.recentInvoices')}</CardTitle>
            <CardDescription>{t('nav.invoices')}</CardDescription>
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
        </div>
      </div>

    </div>
  );
}
