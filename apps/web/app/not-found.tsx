import { getServerT } from '@/lib/server-preferences';
import { Button } from '@dms/ui';
import { FileQuestion } from 'lucide-react';
import Link from 'next/link';

export default async function NotFound() {
  const { t } = await getServerT();
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <FileQuestion className="h-7 w-7" />
        </span>
        <h1 className="text-2xl font-semibold">{t('common.notFoundTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('common.notFoundBody')}</p>
        <Button asChild>
          <Link href="/">{t('common.goHome')}</Link>
        </Button>
      </div>
    </div>
  );
}
