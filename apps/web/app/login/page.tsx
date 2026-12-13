import type { Metadata } from 'next';
import { CheckCircle2 } from 'lucide-react';
import { redirect } from 'next/navigation';
import { LocaleToggle, ThemeToggle } from '@/components/app-toggles';
import { LoginForm } from '@/components/login-form';
import { getServerT } from '@/lib/server-preferences';
import { getSessionUser } from '@/lib/server-session';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(user.isPlatformAdmin ? '/platform/tenants' : '/dashboard');

  const { t } = await getServerT();
  const features = [t('login.feature1'), t('login.feature2'), t('login.feature3')];

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
        <div className="absolute -end-24 -top-24 h-80 w-80 rounded-full bg-white/10" />
        <div className="absolute -bottom-32 -start-16 h-96 w-96 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-lg font-bold">
            D
          </span>
          <div>
            <p className="text-lg font-semibold">{t('app.name')}</p>
            <p className="text-sm text-primary-foreground/70">{t('app.tagline')}</p>
          </div>
        </div>

        <div className="relative max-w-md space-y-6">
          <h1 className="text-balance text-3xl font-semibold leading-tight">
            {t('app.description')}
          </h1>
          <ul className="space-y-3">
            {features.map((feature) => (
              <li key={feature} className="flex items-center gap-3 text-sm text-primary-foreground/90">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {feature}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-primary-foreground/60">
          © {new Date().getFullYear()} {t('app.name')}
        </p>
      </div>

      <div className="flex min-h-screen flex-col bg-background px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              D
            </span>
            <span className="text-sm font-semibold">{t('app.name')}</span>
          </div>
          <div className="ms-auto flex items-center gap-1">
            <LocaleToggle />
            <ThemeToggle />
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-sm py-10">
          <div className="mb-8 space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{t('login.title')}</h2>
            <p className="text-sm text-muted-foreground">{t('login.subtitle')}</p>
          </div>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
