'use client';

import {
  AI_DAILY_LIMIT_DEFAULT,
  AI_DEFAULT_URLS,
  AI_PROVIDER_KINDS,
  type AiProviderDto,
  type AiProviderKind,
  type AiSharedProviderDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api-client';
import { aiTargetName, useAiError, useAiStatus } from '@/lib/assistant';
import { qk } from '@/lib/query-keys';
import { useMe } from '../app/providers';
import { Field, FormError } from '../ui/field';

const primaryBtn =
  'h-9 rounded-lg bg-accent px-3.5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-11';
const secondaryBtn =
  'h-9 rounded-lg border border-border px-3.5 text-[14px] hover:bg-hover disabled:opacity-50 touch:h-11';

/** KI-Anbieter: eigener für jede Person, dazu einer für alle (Admins) */
export function AssistantSettings() {
  const t = useTranslations('assistant.settings');
  const me = useMe();
  const status = useAiStatus();
  const shared = useQuery({
    queryKey: qk.aiShared,
    queryFn: () => apiGet<{ provider: AiSharedProviderDto | null }>('/assistant/shared-provider'),
    enabled: me.user.isAdmin,
  });
  if (!status.data) return null;
  const { own, shared: forAll, active } = status.data;
  return (
    <>
      <Block title={t('title')} description={t('description')}>
        <p
          className="rounded-lg bg-bg-sidebar px-3 py-2.5 text-[13px] leading-relaxed"
          data-testid="ai-status"
        >
          {!active
            ? t('off')
            : own
              ? t('activeOwn', { name: aiTargetName(active), model: active.model })
              : t('activeShared', {
                  name: aiTargetName(active),
                  model: active.model,
                  used: forAll!.usedToday,
                  limit: forAll!.dailyLimit,
                })}
        </p>
      </Block>
      <Block title={t('ownTitle')} description={t('ownHint')}>
        <ProviderForm key={own ? 'set' : 'new'} saved={own} />
      </Block>
      {me.user.isAdmin && shared.data && (
        <Block title={t('sharedTitle')} description={t('sharedHint')}>
          <ProviderForm
            key={shared.data.provider ? 'set' : 'new'}
            saved={shared.data.provider}
            shared
          />
        </Block>
      )}
    </>
  );
}

function Block({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-border py-6 first:pt-0 last:border-0">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-1 text-[13px] text-fg-muted">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ProviderForm({
  saved,
  shared = false,
}: {
  saved: AiProviderDto | AiSharedProviderDto | null;
  shared?: boolean;
}) {
  const t = useTranslations('assistant.settings');
  const tk = useTranslations('assistant.kinds');
  const qc = useQueryClient();
  const explain = useAiError();
  const listId = useId();
  const [kind, setKind] = useState<AiProviderKind>(saved?.kind ?? 'anthropic');
  const [url, setUrl] = useState(saved?.baseUrl ?? AI_DEFAULT_URLS.anthropic);
  const [key, setKey] = useState('');
  const [model, setModel] = useState(saved?.model ?? '');
  const [limit, setLimit] = useState(
    String(saved && 'dailyLimit' in saved ? saved.dailyLimit : AI_DAILY_LIMIT_DEFAULT),
  );
  const path = shared ? '/assistant/shared-provider' : '/assistant/provider';
  const id = shared ? 'shared' : 'own';
  // Der gespeicherte Schlüssel gilt nur für dieselbe Adresse
  const keepsKey =
    !!saved?.hasKey && saved.kind === kind && saved.baseUrl === url.trim().replace(/\/+$/, '');
  const connection = {
    kind,
    ...(url.trim() ? { baseUrl: url.trim() } : {}),
    ...(key.trim() ? { apiKey: key.trim() } : {}),
  };

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: qk.aiStatus });
    void qc.invalidateQueries({ queryKey: qk.aiShared });
  };
  const models = useMutation({
    mutationFn: () =>
      apiPost<{ models: string[] }>('/assistant/models', {
        ...connection,
        ...(shared ? { shared } : {}),
      }),
  });
  const save = useMutation({
    mutationFn: () =>
      apiPut(path, {
        ...connection,
        model: model.trim(),
        ...(shared ? { dailyLimit: Number(limit) } : {}),
      }),
    onSuccess: () => {
      setKey('');
      refresh();
      toast.success(t('saved'));
    },
  });
  const remove = useMutation({
    mutationFn: () => apiDelete(path),
    onSuccess: refresh,
    onError: (e) => toast.error(explain(e)),
  });
  const choose = (k: AiProviderKind) => {
    setKind(k);
    setUrl(saved?.kind === k ? saved.baseUrl : AI_DEFAULT_URLS[k]);
    setModel(saved?.kind === k ? saved.model : '');
    setKey('');
    models.reset();
    save.reset();
  };
  const error = save.error ?? models.error;

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        models.reset();
        save.mutate();
      }}
      className="flex max-w-[520px] flex-col gap-4"
      data-testid={`ai-provider-${id}`}
    >
      <div
        role="radiogroup"
        aria-label={t('provider')}
        className="grid gap-1 rounded-xl bg-bg-sidebar p-1 sm:grid-cols-3"
      >
        {AI_PROVIDER_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => choose(k)}
            className={cn(
              'h-8 rounded-lg text-[13px] touch:h-10',
              kind === k ? 'bg-bg font-medium shadow-sm' : 'text-fg-muted hover:text-fg',
            )}
            data-testid={`ai-kind-${k}`}
          >
            {tk(k)}
          </button>
        ))}
      </div>
      <p className="-mt-1 text-[13px] leading-relaxed text-fg-muted">{t(`kindHint.${kind}`)}</p>
      <Field
        label={t('url')}
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder={AI_DEFAULT_URLS[kind]}
        hint={kind === 'anthropic' ? undefined : t('urlHint')}
        spellCheck={false}
        autoCapitalize="none"
        data-testid="ai-url"
      />
      <Field
        label={t(kind === 'anthropic' ? 'key' : 'keyOptional')}
        type="password"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder={keepsKey ? t('keySaved') : ''}
        hint={t('keyHint')}
        autoComplete="off"
        data-1p-ignore
        data-testid="ai-key"
      />
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field
            label={t('model')}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            list={listId}
            required
            maxLength={200}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            data-testid="ai-model"
          />
          <datalist id={listId}>
            {models.data?.models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>
        <button
          type="button"
          onClick={() => {
            save.reset();
            models.mutate();
          }}
          disabled={models.isPending}
          className={cn(secondaryBtn, 'shrink-0')}
          data-testid="ai-load-models"
        >
          {t(models.isPending ? 'loading' : 'loadModels')}
        </button>
      </div>
      <p
        className="-mt-2 text-[12px] text-fg-subtle"
        aria-live="polite"
        data-testid="ai-models-info"
      >
        {models.data ? t('modelsFound', { count: models.data.models.length }) : t('modelHint')}
      </p>
      {shared && (
        <Field
          label={t('dailyLimit')}
          type="number"
          min={1}
          max={10_000}
          required
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          hint={t('dailyLimitHint')}
          data-testid="ai-daily-limit"
        />
      )}
      {error && <FormError>{explain(error)}</FormError>}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!model.trim() || save.isPending}
          className={primaryBtn}
          data-testid="ai-save"
        >
          {t('save')}
        </button>
        {saved && (
          <button
            type="button"
            onClick={() => window.confirm(t('removeConfirm')) && remove.mutate()}
            className={cn(secondaryBtn, 'text-[var(--c-red)]')}
            data-testid="ai-remove"
          >
            {t('remove')}
          </button>
        )}
      </div>
    </form>
  );
}
