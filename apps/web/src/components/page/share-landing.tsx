'use client';

import type { JoinShareLinkResultDto, ShareLinkInfoDto } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { AuthShell, submitClass } from '../auth/auth-shell';
import { PageIcon } from './page-icon';

/** 1.3.8: Landeseite eines Freigabelinks (Name eingeben, beitreten, weiter zur Seite). */
export function ShareLanding({ token, info }: { token: string; info: ShareLinkInfoDto }) {
  const t = useTranslations('sharing');
  const tc = useTranslations('common');
  const [name, setName] = useState(info.guestName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const auto = useRef(false);
  const usable = info.status === 'ok' && !info.signedInWithoutAccess;
  const needsName = info.requiresName && !info.guestName;

  const join = async (body: { name?: string }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost<JoinShareLinkResultDto>(
        `/share/${encodeURIComponent(token)}/join`,
        body,
      );
      // Voller Seitenaufruf, damit die Server-Komponenten das neue Gast-Cookie sehen
      window.location.assign(pageHref(res.workspaceId, res.pageId));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  // Leselinks ohne Namen öffnen sofort
  useEffect(() => {
    if (!usable || needsName || auto.current) return;
    auto.current = true;
    void join({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageLine = (
    <span className="mt-3 flex items-center justify-center gap-2 text-[15px] font-medium text-fg">
      <PageIcon icon={info.page.icon} size={18} />
      <span className="truncate">{info.page.title || tc('untitled')}</span>
    </span>
  );

  if (info.status === 'expired')
    return (
      <AuthShell title={t('linkExpiredTitle')}>
        <p className="text-center text-[14px] text-fg-muted" data-testid="share-expired">
          {t('linkExpired')}
        </p>
      </AuthShell>
    );

  if (info.signedInWithoutAccess)
    return (
      <AuthShell title={t('landingTitle', { workspace: info.workspaceName })} intro={pageLine}>
        <p className="text-center text-[14px] text-fg-muted" data-testid="share-signed-in">
          {t('signedInWithoutAccess')}
        </p>
        <button
          type="button"
          className={`${submitClass} mt-4`}
          onClick={() =>
            void apiPost('/auth/logout')
              .catch(() => undefined)
              .then(() => window.location.reload())
          }
          data-testid="share-logout"
        >
          {t('logoutAndOpen')}
        </button>
      </AuthShell>
    );

  return (
    <AuthShell title={t('landingTitle', { workspace: info.workspaceName })} intro={pageLine}>
      <p className="text-center text-[13px] text-fg-muted" data-testid="share-landing-level">
        {t(`landingLevel.${info.level}`)}
      </p>
      {needsName ? (
        <form
          method="post"
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void join({ name: name.trim() });
          }}
        >
          <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
            {t('yourName')}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
              autoComplete="name"
              className="h-9 rounded-lg border border-border bg-bg px-3 text-[14px] text-fg outline-none focus:border-accent"
              data-testid="share-name"
            />
          </label>
          <p className="text-[12px] text-fg-subtle">{t('nameHint')}</p>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className={submitClass}
            data-testid="share-join"
          >
            {t('openPage')}
          </button>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void join({})}
          className={`${submitClass} mt-4`}
          data-testid="share-join"
        >
          {busy ? t('opening') : t('openPage')}
        </button>
      )}
      {error && (
        <p className="mt-3 text-center text-[13px] text-[var(--c-red)]" role="alert">
          {error}
        </p>
      )}
    </AuthShell>
  );
}
