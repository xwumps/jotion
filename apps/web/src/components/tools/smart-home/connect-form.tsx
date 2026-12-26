'use client';

import { KeyRound, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { errorMessage } from '@/lib/api-client';
import { Field, FormError } from '../../ui/field';
import { AppIcon } from '../app-icon';
import { smartProblem, useSmartHomeSettings } from './use-smart-home';

const primary =
  'flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-11 [&_svg]:size-4';

const hostOf = (raw: string) => {
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`).hostname;
  } catch {
    return raw;
  }
};

/** Home Assistant verbinden, mit Anleitung für Token und Freigabe im Heimnetz */
export function ConnectForm({
  supervisor,
  defaultUrl,
}: {
  supervisor: boolean;
  defaultUrl?: string | null;
}) {
  const t = useTranslations('smartHome');
  const { connect } = useSmartHomeSettings();
  const [url, setUrl] = useState(defaultUrl ?? '');
  const [token, setToken] = useState('');
  const problem = smartProblem(connect.error);
  return (
    <div className="mx-auto w-full max-w-[520px]" data-testid="smart-connect">
      <div className="flex flex-col items-center text-center">
        <AppIcon id="smarthome" size={56} />
        <h2 className="mt-4 text-[22px] font-semibold tracking-tight">{t('connect.title')}</h2>
        <p className="mt-1 text-balance text-[15px] text-fg-muted">{t('connect.intro')}</p>
      </div>
      {supervisor && (
        <div className="mt-6 rounded-xl border border-border p-4 text-[14px]">
          <p className="text-fg-muted">{t('connect.supervisor')}</p>
          <button
            type="button"
            className={`${primary} mt-3 w-full`}
            disabled={connect.isPending}
            onClick={() => connect.mutate({ supervisor: true })}
            data-testid="smart-connect-supervisor"
          >
            <ShieldCheck />
            {t('connect.supervisorButton')}
          </button>
        </div>
      )}
      <form
        method="post"
        className="mt-6 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          connect.mutate({ url, token });
        }}
      >
        <Field
          label={t('connect.url')}
          hint={t('connect.urlHint')}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="http://192.168.1.10:8123"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          required
          data-testid="smart-url"
        />
        <Field
          label={t('connect.token')}
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          required
          data-testid="smart-token"
        />
        <ol className="list-decimal space-y-1 pl-5 text-[13px] text-fg-muted">
          <li>{t('connect.step1')}</li>
          <li>{t('connect.step2')}</li>
          <li>{t('connect.step3')}</li>
        </ol>
        {connect.error && (
          <FormError>{problem ? t(`problems.${problem}`) : errorMessage(connect.error)}</FormError>
        )}
        {problem === 'blocked' && (
          <div
            className="rounded-lg border border-border p-3 text-[13px] text-fg-muted"
            data-testid="smart-allowlist"
          >
            <p>{t('connect.allowDocker')}</p>
            <code className="my-2 block select-all overflow-x-auto rounded-md bg-hover px-2 py-1.5 font-mono text-[12.5px] text-fg">
              JOTION_SSRF_ALLOWLIST={hostOf(url.trim())}
            </code>
            <p>{t('connect.allowApp')}</p>
          </div>
        )}
        <button
          type="submit"
          className={primary}
          disabled={connect.isPending || !url.trim() || !token.trim()}
          data-testid="smart-connect-submit"
        >
          <KeyRound />
          {t(connect.isPending ? 'connect.pending' : 'connect.submit')}
        </button>
        <p className="text-center text-[12px] text-fg-subtle">{t('connect.privacy')}</p>
      </form>
    </div>
  );
}
