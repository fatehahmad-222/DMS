'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Input, Label, Spinner } from '@dms/ui';
import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, apiFetch } from '@/lib/api';
import { useApp } from './providers';

const createTenantSchema = z.object({
  name: z.string().trim().min(2),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
  planId: z.string().optional(),
  status: z.enum(['trial', 'active']),
  trialEndsAt: z.string().optional(),
  currency: z.enum(['PKR', 'USD', 'AED']),
  ownerName: z.string().trim().min(2),
  ownerEmail: z.string().trim().email(),
  ownerPassword: z.string().min(8),
});

type FormValues = z.infer<typeof createTenantSchema>;

interface PlanOption {
  id: string;
  code: string;
  name: string;
}

export function TenantCreateDialog({ plans }: { plans: PlanOption[] }) {
  const { t } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(createTenantSchema),
    defaultValues: {
      name: '',
      code: '',
      planId: '',
      status: 'trial',
      trialEndsAt: '',
      currency: 'PKR',
      ownerName: '',
      ownerEmail: '',
      ownerPassword: '',
    },
  });

  const status = watch('status');

  function close() {
    setOpen(false);
    setFormError(null);
  }

  async function onSubmit(values: FormValues) {
    setFormError(null);
    try {
      await apiFetch('/api/platform/tenants', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          code: values.code.toUpperCase(),
          planId: values.planId || null,
          trialEndsAt: values.status === 'trial' ? values.trialEndsAt || null : null,
        }),
      });
      toast.success(t('platform.tenantCreated'));
      reset();
      close();
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setFormError(caught.message);
      } else {
        setFormError(t('platform.createFailed'));
      }
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} type="button">
        <Plus />
        {t('platform.addTenant')}
      </Button>

      {open ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border bg-card p-6 text-card-foreground shadow-lg">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">{t('platform.addTenant')}</h3>
                <p className="text-sm text-muted-foreground">{t('platform.addTenantSubtitle')}</p>
              </div>
              <Button
                aria-label={t('common.close')}
                disabled={isSubmitting}
                onClick={close}
                size="icon"
                type="button"
                variant="ghost"
              >
                <X />
              </Button>
            </div>

            <form className="space-y-4" noValidate onSubmit={handleSubmit(onSubmit)}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="tenant-name">{t('platform.organizationName')}</Label>
                  <Input id="tenant-name" placeholder="Acme Distributors" {...register('name')} />
                  {errors.name ? (
                    <p className="text-xs text-destructive">{t('platform.required')}</p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tenant-code">{t('platform.code')}</Label>
                  <Input id="tenant-code" placeholder="ACME" {...register('code')} />
                  {errors.code ? (
                    <p className="text-xs text-destructive">{t('platform.codeRule')}</p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tenant-currency">{t('platform.currency')}</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    id="tenant-currency"
                    {...register('currency')}
                  >
                    <option value="PKR">PKR</option>
                    <option value="USD">USD</option>
                    <option value="AED">AED</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tenant-plan">{t('platform.plan')}</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    id="tenant-plan"
                    {...register('planId')}
                  >
                    <option value="">{t('platform.noPlan')}</option>
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tenant-status">{t('platform.status')}</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    id="tenant-status"
                    {...register('status')}
                  >
                    <option value="trial">{t('platform.trial')}</option>
                    <option value="active">{t('platform.active')}</option>
                  </select>
                </div>

                {status === 'trial' ? (
                  <div className="space-y-2">
                    <Label htmlFor="tenant-trial">{t('platform.trialEnds')}</Label>
                    <Input id="tenant-trial" type="date" {...register('trialEndsAt')} />
                    <p className="text-xs text-muted-foreground">{t('platform.trialDefault')}</p>
                  </div>
                ) : null}
              </div>

              <div className="space-y-4 border-t pt-4">
                <h4 className="text-sm font-semibold">{t('platform.ownerSection')}</h4>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="owner-name">{t('platform.ownerName')}</Label>
                    <Input id="owner-name" {...register('ownerName')} />
                    {errors.ownerName ? (
                      <p className="text-xs text-destructive">{t('platform.required')}</p>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="owner-email">{t('platform.ownerEmail')}</Label>
                    <Input id="owner-email" type="email" {...register('ownerEmail')} />
                    {errors.ownerEmail ? (
                      <p className="text-xs text-destructive">{t('platform.emailRule')}</p>
                    ) : null}
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="owner-password">{t('platform.ownerPassword')}</Label>
                    <Input
                      autoComplete="new-password"
                      id="owner-password"
                      type="password"
                      {...register('ownerPassword')}
                    />
                    {errors.ownerPassword ? (
                      <p className="text-xs text-destructive">{t('platform.passwordRule')}</p>
                    ) : null}
                  </div>
                </div>
              </div>

              {formError ? (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {formError}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button disabled={isSubmitting} onClick={close} type="button" variant="outline">
                  {t('common.cancel')}
                </Button>
                <Button disabled={isSubmitting} type="submit">
                  {isSubmitting ? <Spinner /> : null}
                  {isSubmitting ? t('platform.creating') : t('platform.createTenant')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
