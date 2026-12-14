import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { ShareLanding } from '@/components/page/share-landing';
import { pageHref } from '@/lib/format';
import { getShareInfo } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  // Titel nicht in Metadaten: Vorschau-Crawler sollen keine Inhalte sehen
  return { title: (await getTranslations('sharing'))('publicTitle'), robots: { index: false } };
}

/**
 * 1.3.8: Einstieg über einen Freigabelink. Mitglieder mit Zugriff landen direkt auf der Seite,
 * alle anderen werden zum Gast (mit Namen, wenn der Link Kommentieren oder Bearbeiten erlaubt)
 * und sehen die Seite dann in der normalen App-Ansicht.
 */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await getShareInfo(token);
  const t = await getTranslations('sharing');
  if (!info)
    return (
      <AuthShell title={t('linkInvalidTitle')}>
        <p className="text-center text-[14px] text-fg-muted" data-testid="public-not-found">
          {t('publicNotFound')}
        </p>
      </AuthShell>
    );
  if (info.status === 'ok' && (info.memberAccess || info.joined))
    redirect(pageHref(info.page.workspaceId, info.page.id));
  return <ShareLanding token={token} info={info} />;
}
