import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { getMe, getSetupStatus } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('loginTitle') };
}

export default async function LoginPage() {
  const status = await getSetupStatus();
  if (status?.setupRequired) redirect('/setup');
  if (await getMe()) redirect('/');
  const t = await getTranslations('auth');
  return (
    <AuthShell title={t('loginTitle')}>
      <Suspense>
        <LoginForm />
      </Suspense>
      {status?.registration === 'closed' ? (
        <p className="mt-6 text-center text-[13px] text-fg-subtle">{t('noAccount')}</p>
      ) : (
        <p className="mt-6 text-center text-[13px] text-fg-subtle">
          {t('noAccountSignup')}{' '}
          <Link href="/signup" className="text-accent underline" data-testid="signup-link">
            {t('signupLink')}
          </Link>
        </p>
      )}
    </AuthShell>
  );
}
