'use client';

import type {
  DatabaseSearchResultDto,
  OptionColor,
  PageIcon as PageIconValue,
  PageScope,
  TablePreviewDto,
  TemplateDto,
} from '@jotion/shared';
import * as D from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  ChevronDown,
  FileText,
  LayoutTemplate,
  Lock,
  Search,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { invalidateTree } from '@/lib/hooks';
import { matches } from '@/lib/icon-data';
import { closeNewPage, useNewPage } from '@/lib/new-page-store';
import { OptionChip } from '../database/cells';
import { PageIcon } from '../page/page-icon';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { autoFocusSearch } from '@/lib/touch';

const SCOPE_KEY = 'jotion.newPageScope';
/** So viele Datenquellen ohne Suche, der Rest hinter „Alle anzeigen“ */
const SOURCES_SHOWN = 4;
/** Vorlagen ohne Suche: die ersten, der Rest über "Alle anzeigen" */
const TEMPLATES_SHOWN = 6;

type Choice =
  | { kind: 'page' }
  | { kind: 'database' }
  | { kind: 'source'; db: DatabaseSearchResultDto }
  | { kind: 'template'; tpl: TemplateDto };

/** Farbtöne der Vorlagen-Karten je Kategorie (wie die Vorlagen-Kacheln in Notion) */
const TEMPLATE_TINT: Record<TemplateDto['category'], OptionColor> = {
  productivity: 'green',
  management: 'orange',
  work: 'yellow',
  school: 'blue',
  organization: 'brown',
  personal: 'pink',
  knowledge: 'purple',
  custom: 'gray',
};

function readScope(): PageScope {
  try {
    return localStorage.getItem(SCOPE_KEY) === 'TEAM' ? 'TEAM' : 'PRIVATE';
  } catch {
    return 'PRIVATE';
  }
}

/** Dialog „Neue Seite“: leere Seite oder Datenbank, bestehende Datenquelle oder Vorlage. */
export function NewPageDialog({ ws }: { ws: string }) {
  const state = useNewPage();
  const open = state.open;
  const parentId = state.open ? state.parentId : undefined;
  const parentTitle = state.open ? state.parentTitle : undefined;
  const presetScope = state.open ? state.scope : undefined;
  const onOpenChange = (o: boolean) => !o && closeNewPage();
  const t = useTranslations('newPage');
  const router = useRouter();
  const qc = useQueryClient();
  const [scope, setScope] = useState<PageScope>('PRIVATE');
  const [query, setQuery] = useState('');
  const [allSources, setAllSources] = useState(false);
  const [allTemplates, setAllTemplates] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setScope(presetScope ?? readScope());
    setQuery('');
    setAllSources(false);
    setAllTemplates(false);
  }, [open, presetScope]);

  const sources = useQuery({
    queryKey: ['new-page-sources', ws],
    queryFn: () => apiGet<DatabaseSearchResultDto[]>(`/workspaces/${ws}/databases?preview=1`),
    enabled: open,
  });
  const templates = useQuery({
    queryKey: ['templates', ws],
    queryFn: () => apiGet<TemplateDto[]>(`/workspaces/${ws}/templates`),
    enabled: open,
  });

  const pickScope = (s: PageScope) => {
    setScope(s);
    try {
      localStorage.setItem(SCOPE_KEY, s);
    } catch {
      // nur für diese Sitzung
    }
  };

  const run = useMutation({
    mutationFn: async (c: Choice): Promise<string> => {
      const title = c.kind === 'page' ? query.trim() || undefined : undefined;
      // Unter einer Seite erbt die neue Seite deren Bereich, sonst der gewählte Bereich
      const place = parentId ? { parentId } : { scope };
      switch (c.kind) {
        case 'page':
          return (await apiPost<{ id: string }>(`/workspaces/${ws}/pages`, { ...place, title })).id;
        case 'database':
          return (await apiPost<{ id: string }>(`/workspaces/${ws}/databases`, place)).id;
        case 'source':
          return (
            await apiPost<{ id: string }>(`/workspaces/${ws}/databases`, {
              ...place,
              sourceDatabaseId: c.db.id,
              title: c.db.title,
            })
          ).id;
        case 'template':
          return (
            await apiPost<{ id: string }>(`/workspaces/${ws}/templates/use`, {
              templateId: c.tpl.id,
              ...place,
            })
          ).id;
      }
    },
    onSuccess: (id) => {
      invalidateTree(qc, ws);
      onOpenChange(false);
      router.push(pageHref(ws, id));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const q = query.trim();
  const shownSources = useMemo(
    () =>
      (sources.data ?? []).filter((d) => !q || matches(`${d.title} ${d.path}`.toLowerCase(), q)),
    [sources.data, q],
  );
  const shownTemplates = useMemo(
    () =>
      (templates.data ?? []).filter(
        (x) => !q || matches(`${x.title} ${x.description}`.toLowerCase(), q),
      ),
    [templates.data, q],
  );

  const choose = (c: Choice) => !run.isPending && run.mutate(c);
  // Enter im Suchfeld: erster Treffer, sonst leere Seite mit dem Suchtext als Titel
  const onEnter = () => {
    if (q && shownSources[0]) return choose({ kind: 'source', db: shownSources[0] });
    if (q && shownTemplates[0]) return choose({ kind: 'template', tpl: shownTemplates[0] });
    choose({ kind: 'page' });
  };

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="jt-overlay fixed inset-0 z-40" />
        <D.Content
          className="fixed inset-0 z-50 flex flex-col bg-bg-sidebar text-fg shadow-popover outline-none md:inset-x-[max(16px,calc(50vw-640px))] md:inset-y-4 md:rounded-2xl md:border md:border-border"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            if (autoFocusSearch()) searchRef.current?.focus();
          }}
          data-testid="new-page-dialog"
          aria-busy={run.isPending || undefined}
        >
          <D.Title className="sr-only">{t('title')}</D.Title>
          <D.Description className="sr-only">{t('description')}</D.Description>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] md:px-5 md:pt-4">
            <D.Close
              className="flex size-7 items-center justify-center rounded-full bg-hover text-fg-muted hover:bg-active"
              aria-label={t('close')}
            >
              <X className="size-4" />
            </D.Close>
            <span className="text-[15px] text-fg-muted">{t('addTo')}</span>
            {parentId ? (
              <span
                className="flex h-8 min-w-0 max-w-[240px] items-center gap-1.5 px-1 text-[15px] font-medium"
                data-testid="new-page-parent"
              >
                <FileText className="size-4 shrink-0" />
                <span className="truncate">{parentTitle || t('untitledParent')}</span>
              </span>
            ) : (
              <Menu>
                <MenuTrigger asChild>
                  <button
                    type="button"
                    className="-ml-1 flex h-8 items-center gap-1.5 rounded-md px-2 text-[15px] font-medium hover:bg-hover"
                    data-testid="new-page-scope"
                  >
                    {scope === 'TEAM' ? <Users className="size-4" /> : <Lock className="size-4" />}
                    {t(scope === 'TEAM' ? 'team' : 'private')}
                    <ChevronDown className="size-3.5 text-fg-muted" />
                  </button>
                </MenuTrigger>
                <MenuContent align="start" className="w-[200px]">
                  <MenuItem icon={Lock} onSelect={() => pickScope('PRIVATE')}>
                    {t('private')}
                  </MenuItem>
                  <MenuItem icon={Users} onSelect={() => pickScope('TEAM')}>
                    {t('team')}
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
            <label className="order-last flex h-10 w-full items-center gap-2 rounded-xl border border-border bg-bg px-3 text-[15px] md:order-none md:mx-auto md:w-[372px]">
              <Search className="size-4 shrink-0 text-fg-subtle" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    onEnter();
                  }
                }}
                placeholder={t('search')}
                aria-label={t('search')}
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
                data-testid="new-page-search"
              />
            </label>
            <span className="hidden w-[150px] md:block" aria-hidden />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
            <div className="mx-auto flex w-full max-w-[720px] flex-col gap-8 pt-4">
              <div className="grid grid-cols-2 gap-3 md:gap-5">
                <BlankCard
                  icon={FileText}
                  label={t('blankPage')}
                  onClick={() => choose({ kind: 'page' })}
                  testId="new-page-blank"
                />
                <BlankCard
                  icon={Table2}
                  label={t('blankDatabase')}
                  onClick={() => choose({ kind: 'database' })}
                  testId="new-page-database"
                />
              </div>

              {shownSources.length > 0 && (
                <Group icon={ArrowUpRight} title={t('dataSources')}>
                  {(allSources || q ? shownSources : shownSources.slice(0, SOURCES_SHOWN)).map(
                    (db) => (
                      <PreviewCard
                        key={db.id}
                        title={db.title || t('untitled')}
                        subtitle={db.path}
                        icon={db.icon}
                        fallbackIcon={Table2}
                        preview={db.preview ?? null}
                        onClick={() => choose({ kind: 'source', db })}
                        testId="new-page-source"
                      />
                    ),
                  )}
                  {!allSources && !q && shownSources.length > SOURCES_SHOWN && (
                    <button
                      type="button"
                      onClick={() => setAllSources(true)}
                      className="h-8 justify-self-start rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover sm:col-span-2"
                      data-testid="new-page-all-sources"
                    >
                      {t('showAll', { count: shownSources.length })}
                    </button>
                  )}
                </Group>
              )}

              {shownTemplates.length > 0 && (
                <>
                  {shownSources.length > 0 && <hr className="border-border" />}
                  <Group icon={LayoutTemplate} title={t('templates')}>
                    {(allTemplates || q
                      ? shownTemplates
                      : shownTemplates.slice(0, TEMPLATES_SHOWN)
                    ).map((tpl) => (
                      <PreviewCard
                        key={tpl.id}
                        title={tpl.title || t('untitled')}
                        subtitle={tpl.description}
                        icon={tpl.icon}
                        preview={tpl.preview}
                        tint={TEMPLATE_TINT[tpl.category]}
                        onClick={() => choose({ kind: 'template', tpl })}
                        testId="new-page-template"
                      />
                    ))}
                    {!allTemplates && !q && shownTemplates.length > TEMPLATES_SHOWN && (
                      <button
                        type="button"
                        onClick={() => setAllTemplates(true)}
                        className="h-8 justify-self-start rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover sm:col-span-2"
                        data-testid="new-page-all-templates"
                      >
                        {t('showAll', { count: shownTemplates.length })}
                      </button>
                    )}
                  </Group>
                </>
              )}

              {q &&
                !shownSources.length &&
                !shownTemplates.length &&
                sources.data &&
                templates.data && (
                  <p className="text-center text-[14px] text-fg-muted">
                    {t('enterHint', { title: q })}
                  </p>
                )}
            </div>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function BlankCard({
  icon: Icon,
  label,
  onClick,
  testId,
}: {
  icon: typeof FileText;
  label: string;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[100px] flex-col justify-between rounded-2xl border border-border bg-bg-sidebar p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-hover active:bg-pressed md:p-5"
      data-testid={testId}
    >
      <Icon className="size-5 text-fg-muted" strokeWidth={1.75} />
      <span className="text-[16px] font-semibold">{label}</span>
    </button>
  );
}

function Group({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof FileText;
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-4 flex items-center gap-2 text-[16px] font-semibold text-fg-muted">
        <Icon className="size-4" />
        {title}
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-5">{children}</div>
    </section>
  );
}

/** Tönung aus der Optionsfarbe: Hintergrund und Titelfarbe der Vorlagen-Karten */
const TINT_BG: Record<OptionColor, string> = {
  default: 'var(--color-hover)',
  gray: 'color-mix(in srgb, #787774 8%, var(--color-bg))',
  brown: 'color-mix(in srgb, #9f6b53 9%, var(--color-bg))',
  orange: 'color-mix(in srgb, #d9730d 9%, var(--color-bg))',
  yellow: 'color-mix(in srgb, #cb912f 10%, var(--color-bg))',
  green: 'color-mix(in srgb, #448361 9%, var(--color-bg))',
  blue: 'color-mix(in srgb, #337ea9 9%, var(--color-bg))',
  purple: 'color-mix(in srgb, #9065b0 9%, var(--color-bg))',
  pink: 'color-mix(in srgb, #c14c8a 9%, var(--color-bg))',
  red: 'color-mix(in srgb, #d44c47 9%, var(--color-bg))',
};

function PreviewCard({
  title,
  subtitle,
  icon,
  fallbackIcon: Fallback,
  preview,
  tint,
  onClick,
  testId,
}: {
  title: string;
  subtitle: string;
  icon: PageIconValue | null;
  fallbackIcon?: typeof FileText;
  preview: TablePreviewDto | null;
  tint?: OptionColor;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex h-[216px] flex-col overflow-hidden rounded-2xl border border-border pl-6 pt-5 text-left hover:brightness-[0.98] active:brightness-95"
      style={{ background: tint ? TINT_BG[tint] : 'var(--color-hover)' }}
      data-testid={testId}
      data-title={title}
    >
      <span className="block truncate pr-6 text-[16px] font-semibold">{title}</span>
      <span className="mt-0.5 line-clamp-2 pr-6 text-[14px] text-fg-muted">{subtitle || ' '}</span>
      <span className="mt-4 flex min-h-0 flex-1 flex-col rounded-tl-xl border-l border-t border-border bg-bg pl-5 pt-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <span className="flex items-center gap-1.5 text-[15px] font-semibold">
          {!icon && Fallback ? (
            <Fallback className="size-[17px] shrink-0 text-fg-muted" strokeWidth={1.75} />
          ) : (
            <PageIcon icon={icon} size={17} />
          )}
          <span className="truncate">{title}</span>
        </span>
        {preview && preview.columns.length > 0 && <MiniTable preview={preview} />}
      </span>
    </button>
  );
}

function MiniTable({ preview }: { preview: TablePreviewDto }) {
  const cols = preview.columns.length;
  const rows = preview.rows.length ? preview.rows : [Array<null>(cols).fill(null)];
  return (
    <span
      className="mt-3 grid text-[11px] text-fg-muted"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {preview.columns.map((c, i) => (
        <span key={`h${i}`} className="truncate border-b border-border pb-1 pr-2">
          {c}
        </span>
      ))}
      {rows.map((r, ri) =>
        r.map((cell, ci) => (
          <span
            key={`${ri}:${ci}`}
            className="flex h-[25px] items-center overflow-hidden border-b border-border pr-2"
          >
            {cell ? (
              <span className="origin-left scale-[0.8]">
                <OptionChip name={cell.name} color={cell.color} />
              </span>
            ) : (
              <span className="h-1.5 w-3/4 rounded-full bg-active" />
            )}
          </span>
        )),
      )}
    </span>
  );
}
