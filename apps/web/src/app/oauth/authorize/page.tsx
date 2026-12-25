import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { OAuthConsent } from '@/components/auth/oauth-consent';
import { getAccount, getOAuthRequest } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('oauth'))('title'), referrer: 'no-referrer' };
}

/** Zustimmung, wenn sich ein KI-Programm über OAuth verbinden möchte */
export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = Object.fromEntries(
    Object.entries(await searchParams).filter(
      (e): e is [string, string] => typeof e[1] === 'string',
    ),
  );
  const query = new URLSearchParams(params).toString();
  const me = await getAccount();
  if (!me) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${query}`)}`);
  const t = await getTranslations('oauth');
  const info = await getOAuthRequest(query);
  if (!info || typeof info === 'string')
    return (
      <AuthShell title={t('invalid')} intro={t('invalidHint')}>
        {info && (
          <p className="text-center text-[13px] text-fg-subtle" data-testid="oauth-error">
            {info}
          </p>
        )}
      </AuthShell>
    );
  return (
    <AuthShell title={t('title')}>
      <OAuthConsent info={info} request={params} email={me.user.email} />
    </AuthShell>
  );
}
