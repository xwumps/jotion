import { BRAND } from '@jotion/shared';
import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ThemeProvider } from '@/components/theme-provider';
import { APPEARANCE_SCRIPT } from '@/lib/appearance-script';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return {
    title: { default: BRAND.name, template: BRAND.titleTemplate },
    description: t('description'),
    applicationName: BRAND.name,
    // 1.2: iOS öffnet Jotion vom Home-Bildschirm als eigene App (Symbol: app/apple-icon.png)
    appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: 'default' },
    formatDetection: { telephone: false },
    // Ältere iOS-Versionen werten nur diese Angabe aus (Next setzt nur mobile-web-app-capable)
    other: { 'apple-mobile-web-app-capable': 'yes' },
  };
}

export const viewport: Viewport = {
  // Inhalt bis an den Rand (Notch); Abstände über env(safe-area-inset-*) im App-Layout
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#191919' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider>
          <ThemeProvider>{children}</ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
