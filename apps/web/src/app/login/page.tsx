import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { getAccount, getSetupStatus } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('loginTitle') };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const status = await getSetupStatus();
  if (status?.setupRequired) redirect('/setup');
  if (await getAccount()) redirect('/');
  const t = await getTranslations('auth');
  const { deleted } = await searchParams;
  return (
    <AuthShell title={t('loginTitle')}>
      {deleted === '1' && (
        <p
          className="mb-4 rounded-md bg-hover px-3 py-2 text-[13px] text-fg-muted"
          role="status"
          data-testid="account-deleted"
        >
          {t('accountDeleted')}
        </p>
      )}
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
