'use client';

import { Button } from '@dms/ui';
import { Languages, Moon, Sun } from 'lucide-react';
import { useApp } from './providers';

export function ThemeToggle() {
  const { theme, toggleTheme, t } = useApp();
  return (
    <Button
      aria-label={theme === 'dark' ? t('common.light') : t('common.dark')}
      title={theme === 'dark' ? t('common.light') : t('common.dark')}
      className="text-muted-foreground"
      onClick={toggleTheme}
      size="icon"
      variant="ghost"
    >
      {theme === 'dark' ? <Sun /> : <Moon />}
    </Button>
  );
}

export function LocaleToggle() {
  const { locale, setLocale, t } = useApp();
  const next = locale === 'en' ? 'ur' : 'en';
  return (
    <Button
      aria-label={t('common.language')}
      title={t('common.language')}
      className="gap-1.5 px-2 text-muted-foreground"
      onClick={() => setLocale(next)}
      size="sm"
      variant="ghost"
    >
      <Languages className="h-4 w-4" />
      <span className="text-xs font-semibold">{locale === 'en' ? 'اردو' : 'EN'}</span>
    </Button>
  );
}
