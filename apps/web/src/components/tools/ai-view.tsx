'use client';

import type { AiMemoryDto, CreatedApiTokenDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, FileText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSyncExternalStore, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref, relativeTime } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { ApiTokenList } from '../settings/api-tokens';
import { Select } from '../ui/select';
import { inputClass } from '../ui/field';
import { ToolPage } from './tool-page';

const APPS = ['web', 'code', 'desktop', 'other'] as const;
type App = (typeof APPS)[number];

/** Fertige Einrichtung je Programm; ohne Token mit Platzhalter */
function setup(app: Exclude<App, 'web'>, url: string, token: string): string {
  if (app === 'code')
    return `claude mcp add --transport http --scope user jotion ${url} --header "Authorization: Bearer ${token}"`;
  const server =
    app === 'desktop'
      ? {
          // Claude Desktop startet nur lokale Programme; mcp-remote reicht an die Adresse weiter
          command: 'npx',
          args: [
            '-y',
            'mcp-remote',
            url,
            '--header',
            'Authorization:${JOTION_AUTH}',
            ...(url.startsWith('http://') ? ['--allow-http'] : []),
          ],
          env: { JOTION_AUTH: `Bearer ${token}` },
        }
      : { type: 'http', url, headers: { Authorization: `Bearer ${token}` } };
  return JSON.stringify({ mcpServers: { jotion: server } }, null, 2);
}

/** KI-Programme verbinden und sehen, was sie sich gemerkt haben */
export function AiView({ ws }: { ws: string }) {
  const t = useTranslations('ai');
  const scopes = useTranslations('apiTokens.scopes');
  const qc = useQueryClient();
  const [app, setApp] = useState<App>('code');
  const [scope, setScope] = useState<'read' | 'write'>('write');
  const [token, setToken] = useState<string | null>(null);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => '',
  );
  const url = `${origin}/api/mcp`;
  const oauth = useQuery({
    queryKey: qk.aiMemory(ws),
    queryFn: () => apiGet<AiMemoryDto>(`/workspaces/${ws}/ai-memory`),
    select: (m) => m.oauth,
  }).data;
  const create = useMutation({
    mutationFn: () =>
      apiPost<CreatedApiTokenDto>('/me/tokens', {
        name: app === 'other' ? 'KI (MCP)' : t(`apps.${app}`),
        scope,
      }),
    onSuccess: (tok) => {
      setToken(tok.token);
      void qc.invalidateQueries({ queryKey: qk.apiTokens });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ToolPage ws={ws} id="ai">
      <div className="flex w-full max-w-[680px] flex-col gap-9">
        <p className="text-[15px] leading-relaxed text-fg-muted">{t('intro')}</p>

        <Section title={t('connect')}>
          <CodeBox label={t('address')} text={url} testId="ai-url" />
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('app')}>
            {APPS.filter((a) => a !== 'web' || oauth).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={app === a}
                onClick={() => {
                  setApp(a);
                  // Jedes Programm bekommt sein eigenes Token, einzeln widerrufbar
                  setToken(null);
                }}
                className={cn(
                  'rounded-full border px-3 py-1 text-[13px] touch:py-2',
                  app === a
                    ? 'border-accent text-accent'
                    : 'border-border text-fg-muted hover:bg-hover',
                )}
                data-testid={`ai-app-${a}`}
              >
                {t(`apps.${a}`)}
              </button>
            ))}
          </div>
          <p className="text-[13px] text-fg-muted">{t(`howto.${app}`)}</p>
          {app === 'web' ? (
            origin.startsWith('http://') && (
              <p
                className="rounded-md bg-[var(--cb-yellow)] px-3 py-2 text-[13px]"
                data-testid="ai-needs-https"
              >
                {t('needsHttps')}
              </p>
            )
          ) : (
            <>
              <CodeBox text={setup(app, url, token ?? 'jtn_…')} testId="ai-setup" />
              {token ? (
                <p
                  className="text-[13px] text-[var(--c-green)]"
                  role="status"
                  data-testid="ai-created"
                >
                  {t('created')}
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-[190px]">
                    <Select
                      className={inputClass}
                      value={scope}
                      onChange={(e) => setScope(e.target.value as 'read' | 'write')}
                      aria-label={t('scope')}
                      data-testid="ai-scope"
                    >
                      <option value="write">{scopes('write')}</option>
                      <option value="read">{scopes('read')}</option>
                    </Select>
                  </div>
                  <button
                    type="button"
                    onClick={() => create.mutate()}
                    disabled={create.isPending}
                    className="h-9 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                    data-testid="ai-create"
                  >
                    {t('create')}
                  </button>
                  <span className="text-[12px] text-fg-subtle">{t('createHint')}</span>
                </div>
              )}
            </>
          )}
          <p className="text-[12px] leading-relaxed text-fg-subtle">{t('safety')}</p>
        </Section>

        <Memory ws={ws} />

        <Section title={t('access')} hint={t('accessHint')}>
          <ApiTokenList />
        </Section>
      </div>
    </ToolPage>
  );
}

function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold">{title}</h2>
          {action}
        </div>
        {hint && <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function CodeBox({ label, text, testId }: { label?: string; text: string; testId: string }) {
  const t = useTranslations('ai');
  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-sidebar py-1 pl-3 pr-1">
      <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all py-1.5 font-mono text-[12px] leading-relaxed">
        {label && <span className="mr-2 font-sans text-fg-muted">{label}</span>}
        <span data-testid={testId}>{text}</span>
      </pre>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard?.writeText(text).then(() => toast.success(t('copied')))
        }
        className="flex h-8 shrink-0 items-center gap-1 rounded px-2 text-[12px] text-fg-muted hover:bg-hover"
        aria-label={t('copy')}
        data-testid={`${testId}-copy`}
      >
        <Copy className="size-3.5" />
        <span className="max-sm:hidden">{t('copy')}</span>
      </button>
    </div>
  );
}

function Memory({ ws }: { ws: string }) {
  const t = useTranslations('ai');
  const locale = useLocale();
  const qc = useQueryClient();
  const memory = useQuery({
    queryKey: qk.aiMemory(ws),
    queryFn: () => apiGet<AiMemoryDto>(`/workspaces/${ws}/ai-memory`),
    staleTime: 0,
  });
  const create = useMutation({
    mutationFn: () => apiPost<AiMemoryDto>(`/workspaces/${ws}/ai-memory`),
    onSuccess: (m) => {
      qc.setQueryData(qk.aiMemory(ws), m);
      void qc.invalidateQueries({ queryKey: qk.sidebar(ws) });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const m = memory.data;
  return (
    <Section
      title={t('memory')}
      hint={t('memoryHint')}
      action={
        m?.pageId ? (
          <Link
            href={pageHref(ws, m.pageId)}
            className="shrink-0 rounded-md px-2 py-1 text-[13px] text-accent hover:bg-hover"
            data-testid="ai-memory-open"
          >
            {t('openMemory')}
          </Link>
        ) : (
          m && (
            <button
              type="button"
              onClick={() => create.mutate()}
              disabled={create.isPending}
              className="shrink-0 rounded-md px-2 py-1 text-[13px] text-accent hover:bg-hover disabled:opacity-50"
              data-testid="ai-memory-create"
            >
              {t('createMemory')}
            </button>
          )
        )
      }
    >
      {memory.isError && (
        <p className="text-[13px] text-[var(--c-red)]">{errorMessage(memory.error)}</p>
      )}
      {m?.topics.length === 0 && (
        <p className="rounded-md border border-border px-3 py-3 text-[13px] text-fg-muted">
          {t('empty')}
        </p>
      )}
      {!!m?.topics.length && (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {m.topics.map((topic) => (
            <li key={topic.id}>
              <Link
                href={pageHref(ws, topic.id)}
                className="flex items-center gap-3 px-3 py-2 text-[14px] hover:bg-hover touch:py-3"
                data-testid="ai-topic"
              >
                <FileText className="size-4 shrink-0 text-fg-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{topic.title}</span>
                <span className="shrink-0 text-[12px] text-fg-muted">
                  {t('entries', { count: topic.entries })}
                  {topic.lastEditedAt && ` · ${relativeTime(topic.lastEditedAt, locale)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
