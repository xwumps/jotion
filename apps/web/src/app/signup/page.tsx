import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { SignupForm } from '@/components/auth/signup-form';
import { getMe, getSetupStatus } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('signupTitle') };
}

/** 1.2: Registrierung ohne Einladung (nur wenn im Admin-Bereich erlaubt). */
export default async function SignupPage() {
  const status = await getSetupStatus();
  if (status?.setupRequired) redirect('/setup');
  if (await getMe()) redirect('/');
  const t = await getTranslations('auth');
  if (status?.registration === 'closed')
    return (
      <AuthShell title={t('signupTitle')} intro={t('signupClosed')}>
        <Link href="/login" className="text-[14px] text-accent underline">
          {t('toLogin')}
        </Link>
      </AuthShell>
    );
  return (
    <AuthShell title={t('signupTitle')} intro={t('signupIntro')}>
      <SignupForm />
      <p className="mt-6 text-center text-[13px] text-fg-subtle">
        {t('haveAccount')}{' '}
        <Link href="/login" className="text-accent underline">
          {t('toLogin')}
        </Link>
      </p>
    </AuthShell>
  );
}
