'use client';

import type { GraphDto, GraphNodeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Maximize, Minus, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { apiGet, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { toolHref } from '@/lib/tools';
import { IconButton } from '../ui/icon-button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Switch } from '../ui/switch';
import { Tooltip } from '../ui/tooltip';
import {
  GraphCanvas,
  NODE_COLORS,
  nodeGroup,
  type GraphHandle,
  type GraphModel,
} from './graph-canvas';
import { ToolPage } from './tool-page';

const SCOPES = ['all', 'TEAM', 'PRIVATE'] as const;
const NOTHING: GraphModel = { nodes: [], links: [] };

/** Seiten als Punkte, Verweise als Linien; mit pageId nur die Umgebung einer Seite */
export function GraphView({ ws, pageId }: { ws: string; pageId?: string }) {
  const t = useTranslations('graph');
  const tc = useTranslations('common');
  const router = useRouter();
  const canvas = useRef<GraphHandle>(null);
  const [rows, setRows] = useState(false);
  const [tree, setTree] = useState(true);
  const [orphans, setOrphans] = useState(true);
  const [scope, setScope] = useState<(typeof SCOPES)[number]>('all');
  const [depth, setDepth] = useState(1);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const params = pageId ? `page=${pageId}&depth=${depth}&tree=${tree}` : `rows=${rows}`;
  const query = useQuery({
    queryKey: ['graph', ws, params],
    queryFn: () => apiGet<GraphDto>(`/workspaces/${ws}/graph?${params}`),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const model = useMemo(
    () => (data ? buildModel(data, { tree, orphans: orphans || !!pageId, scope }) : NOTHING),
    [data, tree, orphans, scope, pageId],
  );

  const q = search.trim().toLowerCase();
  const found = useMemo(
    () => (q ? model.nodes.filter((n) => n.title.toLowerCase().includes(q)) : null),
    [model, q],
  );
  const matches = useMemo(() => (found ? new Set(found.map((n) => n.id)) : null), [found]);
  const current = model.nodes.find((n) => n.id === selected);
  const degree = current
    ? model.links.filter((l) => model.nodes[l.a] === current || model.nodes[l.b] === current).length
    : 0;
  const center = pageId ? model.nodes.find((n) => n.id === pageId) : undefined;
  const title = (n: GraphNodeDto) => n.title || tc('untitled');
  const groups = [...new Set(model.nodes.map(nodeGroup))];

  const pick = (n: GraphNodeDto) => {
    setSelected(n.id);
    setSearch('');
    canvas.current?.focus(n.id);
  };

  return (
    <ToolPage ws={ws} id="graph" wide>
      <div
        className="relative min-h-[420px] flex-1 overflow-hidden border-t border-border"
        data-testid="graph"
        data-nodes={query.isSuccess ? model.nodes.length : undefined}
        data-links={query.isSuccess ? model.links.length : undefined}
      >
        <GraphCanvas
          ref={canvas}
          model={model}
          centerId={pageId}
          selectedId={selected}
          matches={matches}
          untitled={tc('untitled')}
          label={t('summary', { nodes: model.nodes.length, links: model.links.length })}
          onOpen={(id, newTab) =>
            newTab ? window.open(pageHref(ws, id), '_blank') : router.push(pageHref(ws, id))
          }
          onSelect={setSelected}
        />

        <div className="absolute left-3 top-3 flex w-[min(300px,calc(100%-24px))] flex-col gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-bg-elevated pl-2.5 pr-1 shadow-popover">
            <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && found?.[0]) pick(found[0]);
                if (e.key === 'Escape') setSearch('');
              }}
              placeholder={t('search')}
              aria-label={t('search')}
              className="h-9 min-w-0 flex-1 bg-transparent px-1 text-[14px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
              data-testid="graph-search"
            />
            <Popover>
              <Tooltip label={t('filter')}>
                <PopoverTrigger asChild>
                  <IconButton
                    className="size-7"
                    aria-label={t('filter')}
                    data-testid="graph-filter"
                  >
                    <SlidersHorizontal />
                  </IconButton>
                </PopoverTrigger>
              </Tooltip>
              <PopoverContent align="end" className="w-[250px] p-2">
                {pageId ? (
                  <Choice
                    label={t('depth')}
                    value={depth}
                    options={[1, 2, 3].map((d) => [d, String(d)])}
                    onChange={setDepth}
                    testId="graph-depth"
                  />
                ) : (
                  <Choice
                    label={t('scope')}
                    value={scope}
                    options={SCOPES.map((s) => [s, t(`scopes.${s}`)])}
                    onChange={setScope}
                    testId="graph-scope"
                  />
                )}
                <Toggle label={t('tree')} on={tree} set={setTree} testId="graph-tree" />
                {!pageId && (
                  <>
                    <Toggle
                      label={t('orphans')}
                      on={orphans}
                      set={setOrphans}
                      testId="graph-orphans"
                    />
                    <Toggle label={t('rows')} on={rows} set={setRows} testId="graph-rows" />
                  </>
                )}
              </PopoverContent>
            </Popover>
          </div>
          {found && (
            <ul
              className="max-h-[260px] overflow-y-auto rounded-lg bg-bg-elevated p-1 shadow-popover"
              data-testid="graph-results"
            >
              {found.slice(0, 30).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => pick(n)}
                    className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover touch:h-10"
                  >
                    <Dot group={nodeGroup(n)} />
                    <span className="truncate">
                      {n.emoji} {title(n)}
                    </span>
                  </button>
                </li>
              ))}
              {!found.length && (
                <li className="px-2 py-1.5 text-[13px] text-fg-subtle">{t('noMatch')}</li>
              )}
            </ul>
          )}
          {center && (
            <div className="flex w-fit max-w-full items-center gap-1 rounded-lg bg-bg-elevated py-1 pl-2.5 pr-1 text-[13px] shadow-popover">
              <span className="truncate" data-testid="graph-center">
                {t('around', { title: title(center) })}
              </span>
              <Tooltip label={t('showAll')}>
                <Link
                  href={toolHref(ws, 'graph')}
                  aria-label={t('showAll')}
                  className="flex size-6 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-hover"
                  data-testid="graph-all"
                >
                  <X className="size-3.5" />
                </Link>
              </Tooltip>
            </div>
          )}
        </div>

        <div className="absolute bottom-3 right-3 flex flex-col rounded-lg bg-bg-elevated p-0.5 shadow-popover">
          {(
            [
              ['zoomIn', Plus, () => canvas.current?.zoom(1.4)],
              ['zoomOut', Minus, () => canvas.current?.zoom(1 / 1.4)],
              ['fit', Maximize, () => canvas.current?.fit()],
            ] as const
          ).map(([key, Icon, run]) => (
            <Tooltip key={key} label={t(key)}>
              <IconButton className="size-8" aria-label={t(key)} onClick={run}>
                <Icon />
              </IconButton>
            </Tooltip>
          ))}
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-80px)] flex-col items-start gap-2">
          {current && (
            <div
              className="pointer-events-auto max-w-full rounded-lg bg-bg-elevated p-3 shadow-popover"
              data-testid="graph-selected"
            >
              <div className="flex items-start gap-2">
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">
                  {current.emoji} {title(current)}
                </span>
                <IconButton
                  className="-mr-1 -mt-1"
                  aria-label={t('close')}
                  onClick={() => setSelected(null)}
                >
                  <X />
                </IconButton>
              </div>
              <div className="text-[12px] text-fg-subtle">{t('degree', { count: degree })}</div>
              <div className="mt-2 flex gap-1.5 text-[13px]">
                <Link
                  href={pageHref(ws, current.id)}
                  className="flex h-7 items-center gap-1 rounded-md bg-accent px-2.5 font-medium text-white hover:bg-accent-hover touch:h-9"
                  data-testid="graph-open"
                >
                  {t('open')}
                  <ArrowUpRight className="size-3.5" />
                </Link>
                {current.id !== pageId && (
                  <Link
                    href={`${toolHref(ws, 'graph')}?page=${current.id}`}
                    onClick={() => setSelected(null)}
                    className="flex h-7 items-center rounded-md border border-border px-2.5 hover:bg-hover touch:h-9"
                  >
                    {t('surroundings')}
                  </Link>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-subtle">
            {groups.map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <Dot group={k} />
                {t(`legend.${k}`)}
              </span>
            ))}
            {data && data.total > data.nodes.length && (
              <span>{t('truncated', { shown: data.nodes.length, total: data.total })}</span>
            )}
          </div>
        </div>

        {(query.isError || (query.isSuccess && !model.nodes.length)) && (
          <p className="absolute inset-0 m-auto size-fit max-w-[320px] px-4 text-center text-[14px] text-fg-muted">
            {query.isError ? errorMessage(query.error) : t('empty')}
          </p>
        )}
      </div>
    </ToolPage>
  );
}

function Dot({ group }: { group: keyof typeof NODE_COLORS }) {
  return (
    <span
      className="size-2 shrink-0 rounded-full"
      style={{ background: `var(${NODE_COLORS[group]})` }}
      aria-hidden
    />
  );
}

function Toggle({
  label,
  on,
  set,
  testId,
}: {
  label: string;
  on: boolean;
  set: (v: boolean) => void;
  testId: string;
}) {
  return (
    <label className="flex h-8 items-center justify-between gap-3 rounded-md px-1.5 text-[14px] hover:bg-hover touch:h-10">
      {label}
      <Switch checked={on} onCheckedChange={set} data-testid={testId} />
    </label>
  );
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  testId: string;
}) {
  return (
    <div className="px-1.5 pb-1.5 pt-1" role="group" aria-label={label}>
      <div className="mb-1 text-[12px] text-fg-subtle">{label}</div>
      <div className="flex gap-1">
        {options.map(([v, name]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            className={cn(
              'h-7 flex-1 rounded-md px-1 text-[13px] touch:h-9',
              v === value ? 'bg-active font-medium' : 'text-fg-muted hover:bg-hover',
            )}
            data-testid={`${testId}-${v}`}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Gefilterte Punkte und Linien mit neuen Indizes */
export function buildModel(
  data: GraphDto,
  f: { tree: boolean; orphans: boolean; scope: (typeof SCOPES)[number] },
): GraphModel {
  const visible = (i: number) => f.scope === 'all' || data.nodes[i]!.scope === f.scope;
  const links = data.links.map(([a, b]) => ({ a, b, tree: false }));
  const linked = new Set(data.links.map(([a, b]) => `${a}|${b}`));
  if (f.tree)
    data.nodes.forEach((n, i) => {
      if (n.parent === null) return;
      const [a, b] = [Math.min(i, n.parent), Math.max(i, n.parent)];
      // Verweist die Seite auch auf ihre Unterseite, reicht die eine Linie
      if (!linked.has(`${a}|${b}`)) links.push({ a, b, tree: true });
    });
  const shown = links.filter((l) => visible(l.a) && visible(l.b));
  const connected = new Set(shown.flatMap((l) => [l.a, l.b]));
  const index = new Map<number, number>();
  const nodes = data.nodes.filter((_, i) => {
    if (!visible(i) || (!f.orphans && !connected.has(i))) return false;
    index.set(i, index.size);
    return true;
  });
  return {
    nodes,
    links: shown.map((l) => ({ ...l, a: index.get(l.a)!, b: index.get(l.b)! })),
  };
}
