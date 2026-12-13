import type { Metadata, Viewport } from 'next';
import { Providers } from '@/components/providers';
import { dirFor } from '@/lib/i18n';
import { getServerPreferences } from '@/lib/server-preferences';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'DMS', template: '%s · DMS' },
  description: 'Multi-company distribution operations for Pakistan and beyond.',
  applicationName: 'DMS',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1220' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, theme } = await getServerPreferences();
  return (
    <html
      lang={locale}
      dir={dirFor(locale)}
      className={theme === 'dark' ? 'dark' : undefined}
      suppressHydrationWarning
    >
      <body>
        <Providers initialLocale={locale} initialTheme={theme}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
