import type { ListMeta, TenantSummary } from '@dms/shared';
import { formatDate } from '@dms/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dms/ui';
import { Building2, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { TenantCreateDialog } from '@/components/tenant-create-dialog';
import type { MessageKey } from '@/lib/i18n';
import { getServerT } from '@/lib/server-preferences';
import { getSessionUser, serverApiGet } from '@/lib/server-session';

interface PlanRow {
  id: string;
  code: string;
  name: string;
  isActive?: boolean;
}

const STATUSES = ['active', 'trial', 'suspended', 'cancelled'] as const;

function statusVariant(status: string) {
  if (status === 'active') return 'success' as const;
  if (status === 'trial') return 'info' as const;
  if (status === 'suspended') return 'warning' as const;
  if (status === 'cancelled') return 'destructive' as const;
  return 'muted' as const;
}

export default async function PlatformTenantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (!user.isPlatformAdmin) redirect('/dashboard');

  const { t } = await getServerT();
  const raw = await searchParams;
  const search = typeof raw.search === 'string' ? raw.search.trim() : '';
  const status =
    typeof raw.status === 'string' && (STATUSES as readonly string[]).includes(raw.status)
      ? raw.status
      : '';
  const page = Math.max(1, Number.parseInt(typeof raw.page === 'string' ? raw.page : '1', 10) || 1);

  const params = new URLSearchParams({ page: String(page), pageSize: '25' });
  if (search) params.set('search', search);
  if (status) params.set('filter.status', status);

  const response = await serverApiGet<TenantSummary[]>(
    `/api/platform/tenants?${params.toString()}`,
  );
  if (!response) redirect('/login');
  const tenants = response.data;
  const meta: ListMeta | undefined = response.meta;
  const plansResponse = await serverApiGet<PlanRow[]>('/api/platform/plans');
  const plans = (plansResponse?.data ?? []).filter((plan) => plan.isActive !== false);

  const total = meta?.total ?? tenants.length;
  const from = total === 0 ? 0 : (page - 1) * (meta?.pageSize ?? 25) + 1;
  const to = Math.min(page * (meta?.pageSize ?? 25), total);

  const hrefFor = (nextPage: number) => {
    const query = new URLSearchParams();
    if (search) query.set('search', search);
    if (status) query.set('status', status);
    if (nextPage > 1) query.set('page', String(nextPage));
    const suffix = query.toString();
    return `/platform/tenants${suffix ? `?${suffix}` : ''}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{t('platform.tenants')}</h2>
        <p className="text-sm text-muted-foreground">{t('platform.tenantsSubtitle')}</p>
      </div>

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" />
                {t('platform.tenants')}
              </CardTitle>
              <CardDescription>
                {t('platform.showing', { from, to, total })}
              </CardDescription>
            </div>
            <TenantCreateDialog plans={plans.map((plan) => ({ id: plan.id, code: plan.code, name: plan.name }))} />
          </div>

          <form action="/platform/tenants" className="flex flex-wrap items-end gap-2">
            <div className="relative min-w-[14rem] flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label={t('common.search')}
                className="ps-9"
                defaultValue={search}
                name="search"
                placeholder={t('platform.searchPlaceholder')}
              />
            </div>
            <select
              aria-label={t('common.status')}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              defaultValue={status}
              name="status"
            >
              <option value="">{t('platform.allStatuses')}</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t(`platform.${value}` as MessageKey)}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline">
              <Search />
              {t('common.search')}
            </Button>
          </form>
        </CardHeader>
        <CardContent>
          {tenants.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {t('platform.noTenants')}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('platform.tenant')}</TableHead>
                  <TableHead>{t('platform.plan')}</TableHead>
                  <TableHead>{t('platform.status')}</TableHead>
                  <TableHead className="text-end">{t('platform.users')}</TableHead>
                  <TableHead className="text-end">{t('platform.invoicesThisMonth')}</TableHead>
                  <TableHead>{t('platform.trialEnds')}</TableHead>
                  <TableHead>{t('platform.created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tenants.map((tenant) => (
                  <TableRow key={tenant.id}>
                    <TableCell>
                      <div className="font-medium">{tenant.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">{tenant.code}</div>
                    </TableCell>
                    <TableCell>
                      {tenant.planName ? (
                        <Badge variant="secondary">{tenant.planName}</Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(tenant.status)}>
                        {t(`platform.${tenant.status}` as MessageKey)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs">
                      {tenant.usage?.users ?? 0}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs">
                      {tenant.usage?.invoicesThisMonth ?? 0}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {tenant.trialEndsAt ? formatDate(tenant.trialEndsAt) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {tenant.createdAt ? formatDate(tenant.createdAt) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {meta && meta.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {t('common.page')} {meta.page} {t('common.of')} {meta.totalPages}
              </p>
              <div className="flex items-center gap-2">
                {meta.hasPrev ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={hrefFor(meta.page - 1)}>
                      <ChevronLeft className="rtl:rotate-180" />
                      {t('common.previous')}
                    </Link>
                  </Button>
                ) : (
                  <Button disabled size="sm" variant="outline">
                    <ChevronLeft className="rtl:rotate-180" />
                    {t('common.previous')}
                  </Button>
                )}
                {meta.hasNext ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={hrefFor(meta.page + 1)}>
                      {t('common.next')}
                      <ChevronRight className="rtl:rotate-180" />
                    </Link>
                  </Button>
                ) : (
                  <Button disabled size="sm" variant="outline">
                    {t('common.next')}
                    <ChevronRight className="rtl:rotate-180" />
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
