'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Toaster } from 'sonner';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  dirFor,
  translate,
  type Locale,
  type MessageKey,
  type Theme,
} from '@/lib/i18n';

interface AppContextValue {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  theme: Theme;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  setLocale: (locale: Locale) => void;
  toggleTheme: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used within Providers');
  return value;
}

function persistCookie(name: string, value: string): void {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}

export function Providers({
  children,
  initialLocale,
  initialTheme,
}: {
  children: ReactNode;
  initialLocale: Locale;
  initialTheme: Theme;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dirFor(locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const setLocale = useCallback(
    (next: Locale) => {
      persistCookie(LOCALE_COOKIE, next);
      setLocaleState(next);
      router.refresh();
    },
    [router],
  );

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark';
      persistCookie(THEME_COOKIE, next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );

  const value = useMemo<AppContextValue>(
    () => ({ locale, dir: dirFor(locale), theme, t, setLocale, toggleTheme }),
    [locale, theme, t, setLocale, toggleTheme],
  );

  return (
    <AppContext.Provider value={value}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster
          closeButton
          richColors
          theme={theme}
          position={locale === 'ur' ? 'bottom-left' : 'bottom-right'}
        />
      </QueryClientProvider>
    </AppContext.Provider>
  );
}
