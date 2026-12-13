'use client';

import { Button } from '@dms/ui';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useApp } from '@/components/providers';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useApp();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="h-7 w-7" />
      </span>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{t('common.errorTitle')}</h2>
        <p className="text-sm text-muted-foreground">
          {error.message || t('common.errorBody')}
        </p>
      </div>
      <Button onClick={reset} variant="outline">
        <RefreshCw />
        {t('common.retry')}
      </Button>
    </div>
  );
}
