import { BRAND } from '@jotion/shared';
import type { MetadataRoute } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';

/**
 * Web-App-Manifest: "Zum Home-Bildschirm" auf Android und iOS öffnet Jotion als eigene App
 * (ohne Browserleiste). 1.2: feste ID, Bereich, PNG-Symbole und ein maskierbares Symbol.
 * Geteilter Text aus anderen Apps landet in der Schnellerfassung (Android).
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const locale = await getLocale();
  const t = await getTranslations();
  const shortcut = (name: string, url: string) => ({
    name,
    url,
    icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  });
  return {
    lang: locale,
    id: '/',
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.tagline[locale === 'en' ? 'en' : 'de'],
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    shortcuts: [
      shortcut(t('tools.items.today.name'), '/go/today'),
      shortcut(t('capture.title'), '/go/capture'),
      shortcut(t('commands.newPage.name'), '/go/new'),
    ],
    share_target: {
      action: '/go/capture',
      method: 'GET',
      params: { title: 'title', text: 'text', url: 'url' },
    } as MetadataRoute.Manifest['share_target'],
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
