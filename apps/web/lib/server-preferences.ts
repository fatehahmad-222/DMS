import { cookies } from 'next/headers';
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  normalizeLocale,
  normalizeTheme,
  translate,
  type Locale,
  type MessageKey,
  type Theme,
} from './i18n';

export async function getServerPreferences(): Promise<{ locale: Locale; theme: Theme }> {
  const store = await cookies();
  return {
    locale: normalizeLocale(store.get(LOCALE_COOKIE)?.value),
    theme: normalizeTheme(store.get(THEME_COOKIE)?.value),
  };
}

export async function getServerLocale(): Promise<Locale> {
  const store = await cookies();
  return normalizeLocale(store.get(LOCALE_COOKIE)?.value);
}

export async function getServerT(): Promise<{
  locale: Locale;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}> {
  const locale = await getServerLocale();
  return { locale, t: (key, vars) => translate(locale, key, vars) };
}
