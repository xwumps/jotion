'use client';

import type { OAuthRequestDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { apiPost, errorMessage } from '@/lib/api-client';
import { FormError } from '../ui/field';
import { submitClass } from './auth-shell';

export function OAuthConsent({
  info,
  request,
  email,
}: {
  info: OAuthRequestDto;
  request: Record<string, string>;
  email: string;
}) {
  const t = useTranslations('oauth');
  const [scope, setScope] = useState<'read' | 'write'>(info.readOnly ? 'read' : 'write');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const decide = async (allow: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiPost<{ redirectTo: string }>('/oauth/authorize', {
        request,
        allow,
        scope,
      });
      window.location.assign(r.redirectTo);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <form
      method="post"
      className="flex flex-col gap-4 text-[14px]"
      onSubmit={(e) => {
        e.preventDefault();
        void decide(true);
      }}
    >
      <p className="break-words text-center" data-testid="oauth-client">
        {t.rich('request', { name: () => <strong key="n">{info.clientName}</strong> })}
      </p>
      <div className="rounded-lg border border-border px-3 py-2.5 text-center">
        <div className="text-[12px] text-fg-muted">{t('target')}</div>
        <div className="break-all text-[16px] font-semibold" data-testid="oauth-host">
          {info.redirectHost}
        </div>
        {info.local && <div className="text-[12px] text-fg-muted">{t('local')}</div>}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[12px] font-medium text-fg-muted">{t('scope')}</legend>
        {(['read', 'write'] as const).map((s) => (
          <label
            key={s}
            className={cn(
              'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2',
              scope === s ? 'border-accent' : 'border-border hover:bg-hover',
            )}
          >
            <input
              type="radio"
              name="scope"
              value={s}
              checked={scope === s}
              onChange={() => setScope(s)}
              className="mt-1 accent-[var(--accent)]"
              data-testid={`oauth-scope-${s}`}
            />
            <span>
              <span className="block font-medium">{t(s)}</span>
              <span className="block text-[12px] text-fg-muted">{t(`${s}Hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-[12px] leading-relaxed text-fg-muted">{t('warning')}</p>
      <FormError>{error}</FormError>
      <div className="flex flex-col gap-2">
        <button type="submit" className={submitClass} disabled={busy} data-testid="oauth-allow">
          {t('allow')}
        </button>
        <button
          type="button"
          onClick={() => void decide(false)}
          disabled={busy}
          className="h-9 w-full rounded-lg border border-border text-[14px] hover:bg-hover disabled:opacity-60"
          data-testid="oauth-deny"
        >
          {t('deny')}
        </button>
      </div>
      <p className="text-center text-[12px] text-fg-subtle">
        {t('account', { email })}. {t('revokeHint')}
      </p>
    </form>
  );
}
