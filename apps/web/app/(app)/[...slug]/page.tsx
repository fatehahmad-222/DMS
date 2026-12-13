import { Button, Card, CardContent } from '@dms/ui';
import { ArrowLeft, Construction } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { buildNavigation, findNavItem } from '@/lib/navigation';
import { getServerT } from '@/lib/server-preferences';
import { getSessionUser } from '@/lib/server-session';

export default async function ModulePage({ params }: { params: Promise<{ slug: string[] }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const { slug } = await params;
  const href = `/${slug.join('/')}`;
  const navigation = buildNavigation(user);
  const item = findNavItem(navigation, href);
  if (!item) notFound();

  const { t } = await getServerT();
  const group = navigation.find((entry) => entry.items.includes(item));
  const Icon = item.icon;
  const homeHref = user.isPlatformAdmin ? '/platform/tenants' : '/dashboard';

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Icon className="h-7 w-7" />
          </span>
          <div className="space-y-1">
            {group ? (
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t(group.labelKey)}
              </p>
            ) : null}
            <h2 className="text-xl font-semibold">{t(item.labelKey)}</h2>
          </div>
          <div className="space-y-2">
            <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-amber-600 dark:text-amber-400">
              <Construction className="h-4 w-4" />
              {t('module.subtitle')}
            </p>
            <p className="max-w-md text-sm text-muted-foreground">{t('module.body')}</p>
          </div>
          <Button asChild className="mt-2" variant="outline">
            <Link href={homeHref}>
              <ArrowLeft className="rtl:rotate-180" />
              {t('module.back')}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
