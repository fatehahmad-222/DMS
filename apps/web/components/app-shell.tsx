'use client';

import type { AuthUser } from '@dms/shared';
import { Button, cn } from '@dms/ui';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { buildNavigation, findNavItem } from '@/lib/navigation';
import { LocaleToggle, ThemeToggle } from './app-toggles';
import { useApp } from './providers';
import { UserMenu } from './user-menu';

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ user, children }: { user: AuthUser; children: ReactNode }) {
  const { t } = useApp();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const navigation = buildNavigation(user);
  const current = findNavItem(navigation, pathname);
  const title = current ? t(current.labelKey) : t('app.name');
  const homeHref = user.isPlatformAdmin ? '/platform/tenants' : '/dashboard';

  return (
    <div className="min-h-screen bg-muted/30">
      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 start-0 z-40 w-64 flex-col bg-sidebar text-sidebar-foreground lg:flex',
          open ? 'flex' : 'hidden',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/5 px-4">
          <Link className="flex min-w-0 items-center gap-3" href={homeHref} onClick={() => setOpen(false)}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              D
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-white">
                {user.tenant?.name ?? t('app.name')}
              </span>
              <span className="block truncate text-[11px] text-sidebar-foreground/60">
                {user.isPlatformAdmin ? t('nav.platform') : t('app.tagline')}
              </span>
            </span>
          </Link>
          <Button
            aria-label={t('common.closeMenu')}
            className="text-sidebar-foreground hover:bg-white/5 hover:text-white lg:hidden"
            onClick={() => setOpen(false)}
            size="icon"
            variant="ghost"
          >
            <X />
          </Button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          {navigation.map((group) => (
            <div key={group.labelKey}>
              <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">
                {t(group.labelKey)}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      className={cn(
                        'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                        active
                          ? 'bg-sidebar-active font-medium text-white'
                          : 'text-sidebar-foreground hover:bg-white/5 hover:text-white',
                      )}
                      href={item.href}
                      onClick={() => setOpen(false)}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t(item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/5 px-5 py-4">
          <p className="text-[11px] leading-relaxed text-sidebar-foreground/50">{t('app.description')}</p>
        </div>
      </aside>

      <div className="lg:ps-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur lg:px-8">
          <Button
            aria-label={t('common.openMenu')}
            className="text-muted-foreground lg:hidden"
            onClick={() => setOpen(true)}
            size="icon"
            variant="ghost"
          >
            <Menu />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">{title}</h1>
            {user.tenant ? (
              <p className="truncate text-xs text-muted-foreground">
                {user.tenant.code} · {user.fullName}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <LocaleToggle />
            <ThemeToggle />
            <UserMenu user={user} />
          </div>
        </header>

        <main className="px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
