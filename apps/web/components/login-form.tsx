'use client';

import type { AuthUser } from '@dms/shared';
import { loginSchema } from '@dms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Input, Label, Spinner } from '@dms/ui';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ApiError, apiFetch } from '@/lib/api';
import { useApp } from './providers';

type FormValues = z.infer<typeof loginSchema>;
type LoginResponse = { user: AuthUser };

export function LoginForm() {
  const { t } = useApp();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      const { user } = await apiFetch<LoginResponse>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      toast.success(`${t('login.title')} · ${user.fullName}`);
      router.replace(user.isPlatformAdmin ? '/platform/tenants' : '/dashboard');
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setError(t('login.invalid'));
      } else if (caught instanceof ApiError) {
        setError(caught.message);
      } else {
        setError(t('login.genericError'));
      }
    }
  }

  function fillDemo(email: string) {
    setValue('email', email, { shouldDirty: true, shouldValidate: true });
    setValue('password', 'Demo@12345', { shouldDirty: true, shouldValidate: true });
  }

  const showDemo = process.env.NODE_ENV !== 'production';

  return (
    <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="space-y-2">
        <Label htmlFor="email">{t('login.email')}</Label>
        <Input
          id="email"
          autoComplete="email"
          autoFocus
          placeholder="owner@demo.dms"
          type="email"
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
        {errors.email ? (
          <p className="text-xs text-destructive">{errors.email.message}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">{t('login.password')}</Label>
        <Input
          id="password"
          autoComplete="current-password"
          placeholder="••••••••"
          type="password"
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
        />
        {errors.password ? (
          <p className="text-xs text-destructive">{errors.password.message}</p>
        ) : null}
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <Button className="w-full" disabled={isSubmitting} size="lg" type="submit">
        {isSubmitting ? <Spinner /> : <ArrowRight className="rtl:rotate-180" />}
        {isSubmitting ? t('login.submitting') : t('login.submit')}
      </Button>

      {showDemo ? (
        <div className="rounded-lg border bg-muted/40 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('login.demoTitle')}
          </p>
          <div className="space-y-1.5 text-sm">
            <button
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start hover:bg-background"
              onClick={() => fillDemo('owner@demo.dms')}
              type="button"
            >
              <span className="text-muted-foreground">{t('login.demoOwner')}</span>
              <span className="font-mono text-xs">owner@demo.dms</span>
            </button>
            <button
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start hover:bg-background"
              onClick={() => fillDemo('platform@demo.dms')}
              type="button"
            >
              <span className="text-muted-foreground">{t('login.demoPlatform')}</span>
              <span className="font-mono text-xs">platform@demo.dms</span>
            </button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t('login.demoPassword')}: <span className="font-mono">Demo@12345</span>
          </p>
        </div>
      ) : null}
    </form>
  );
}
