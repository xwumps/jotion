'use client';

import type { DatabaseDto, GroupBy, MemberDto, RowDto, ViewConfig, ViewDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ChevronDown, ChevronRight, FileText, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { useLoadMore } from '@/lib/use-load-more';
import { PageIcon } from '../../page/page-icon';
import { ValueDisplay } from '../cells';
import { useRows, type DatabaseActions } from '../use-database';
import { useGroupLabels } from './board-view';
import { Card, cardProperties, type CardPreview, type CardSize } from './card';
import {
  buildGroups,
  countsByKey,
  useGroupCounts,
  useGroupRows,
  valueForGroup,
  type GroupInfo,
} from './use-views';

interface Props {
  db: DatabaseDto;
  view: ViewDto;
  search: string;
  members: MemberDto[];
  actions: DatabaseActions;
  editable: boolean;
  onOpenRow: (rowId: string) => void;
  saveConfig: (patch: Partial<ViewConfig>) => void;
}

type Layout = 'list' | 'gallery' | 'feed';

/** Liste, Galerie und Feed: ohne Gruppierung eine Fläche, mit Gruppierung einklappbare Abschnitte. */
export function ListGalleryView(props: Props & { layout: Layout }) {
  const { db, view, search, members, saveConfig } = props;
  const locale = useLocale();
  const labels = useGroupLabels();
  const by = view.config.groupBy;
  const prop = by ? db.properties.find((p) => p.id === by.propertyId) : undefined;
  const counts = useGroupCounts(db, view, search, Boolean(prop));
  if (!by || !prop) return <Section {...props} group={null} />;
  const groups = buildGroups(prop, by, countsByKey(counts.data), members, locale, labels).filter(
    (g) => !g.hidden,
  );
  const toggle = (key: string) => {
    const collapsed = by.collapsed.includes(key)
      ? by.collapsed.filter((k) => k !== key)
      : [...by.collapsed, key];
    saveConfig({ groupBy: { ...by, collapsed } as GroupBy });
  };
  return (
    <div className="flex flex-col gap-3 pt-2" data-testid={`${props.layout}-groups`}>
      {groups.map((g) => (
        <div key={g.key} data-testid="view-group" data-group={g.key}>
          <button
            type="button"
            onClick={() => toggle(g.key)}
            aria-expanded={!by.collapsed.includes(g.key)}
            className="flex h-8 items-center gap-1.5 rounded-md px-1 text-[14px] font-medium hover:bg-hover"
          >
            {by.collapsed.includes(g.key) ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
            <span>{g.label}</span>
            <span className="text-[12px] font-normal text-fg-subtle">{g.count}</span>
          </button>
          {!by.collapsed.includes(g.key) && <Section {...props} group={g} />}
        </div>
      ))}
    </div>
  );
}

function Section({
  db,
  view,
  search,
  members,
  actions,
  editable,
  onOpenRow,
  layout,
  group,
}: Props & { layout: Layout; group: GroupInfo | null }) {
  const t = useTranslations('views');
  const flat = useRows(db, view, search, { preview: layout !== 'list', enabled: !group });
  const grouped = useGroupRows(db, view, search, group?.key, undefined, {
    preview: layout !== 'list',
    enabled: Boolean(group),
  });
  const q = group ? grouped : flat;
  const rows: RowDto[] = useMemo(() => q.data?.pages.flatMap((p) => p.rows) ?? [], [q.data]);
  const cfg = view.config;
  const props = cardProperties(db, cfg);
  // Nachladen, sobald das Ende sichtbar wird
  const sentinel = useLoadMore(q);

  const newRow = () => {
    const prop = cfg.groupBy && db.properties.find((p) => p.id === cfg.groupBy!.propertyId);
    const v = prop && group ? valueForGroup(prop, group.key) : undefined;
    actions.createRow.mutate(
      {
        afterId: rows.at(-1)?.id,
        ...(prop && v !== undefined && prop.type !== 'title' ? { values: { [prop.id]: v } } : {}),
      },
      { onSuccess: (row) => onOpenRow(row.id) },
    );
  };

  const more = q.hasNextPage && (
    <div ref={sentinel} className="py-1">
      <button
        type="button"
        onClick={() => void q.fetchNextPage()}
        className="h-7 rounded-md px-2 text-[12px] text-fg-subtle hover:bg-hover"
      >
        {t('loadMore')}
      </button>
    </div>
  );
  const add = editable && (
    <button
      type="button"
      onClick={newRow}
      className="flex h-8 items-center gap-1 rounded-md px-1.5 text-[14px] text-fg-subtle hover:bg-hover"
      data-testid={`${layout}-new`}
    >
      <Plus className="size-4" />
      {t('new')}
    </button>
  );

  if (layout === 'gallery') {
    const g = {
      cardPreview: 'cover',
      cardSize: 'medium',
      previewPropertyId: null,
      fitImage: false,
      ...cfg.gallery,
    };
    const min = g.cardSize === 'small' ? 180 : g.cardSize === 'large' ? 320 : 240;
    return (
      <div className="pt-2" data-testid="gallery">
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` }}
        >
          {rows.map((row) => (
            <Card
              key={row.id}
              db={db}
              row={row}
              props={props}
              members={members}
              preview={g.cardPreview as CardPreview}
              previewPropertyId={g.previewPropertyId}
              fit={g.fitImage}
              size={g.cardSize as CardSize}
              onOpen={() => onOpenRow(row.id)}
            />
          ))}
        </div>
        {more}
        {add}
      </div>
    );
  }

  if (layout === 'feed') {
    // Feed wie in Notion: Beiträge untereinander mit Eigenschaften und Inhaltsvorschau
    return (
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-3 pt-2" data-testid="feed">
        {rows.map((row) => (
          <article
            key={row.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpenRow(row.id)}
            onKeyDown={(e) => e.key === 'Enter' && onOpenRow(row.id)}
            className="cursor-pointer rounded-lg border border-border bg-bg-elevated p-4 shadow-sm transition-colors hover:bg-hover"
            data-testid="feed-item"
            data-row={row.id}
          >
            <div className="flex items-center gap-2">
              <span data-row-icon className="contents">
                {row.icon ? (
                  <PageIcon icon={row.icon} size={20} />
                ) : (
                  <FileText className="size-5 shrink-0 text-fg-subtle" />
                )}
              </span>
              <div
                role="heading"
                aria-level={3}
                className={cn(
                  'line-clamp-2 min-w-0 flex-1 break-words text-[16px] font-semibold',
                  !row.title && 'text-fg-subtle',
                )}
              >
                {row.title || t('untitled')}
              </div>
            </div>
            {props.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-muted">
                {props.map((p) => (
                  <div
                    key={p.id}
                    className="flex max-w-[240px] items-center truncate [&_*]:text-[12px]"
                    title={p.name}
                  >
                    <ValueDisplay prop={p} row={row} members={members} />
                  </div>
                ))}
              </div>
            )}
            {row.preview?.text && (
              <div
                className="mt-2 line-clamp-4 whitespace-pre-line text-[14px] text-fg-muted"
                data-testid="feed-text"
              >
                {row.preview.text}
              </div>
            )}
            {row.preview?.image && (
              <img
                src={row.preview.image}
                alt=""
                loading="lazy"
                className="mt-3 max-h-[320px] w-full rounded-md object-cover"
              />
            )}
          </article>
        ))}
        {more}
        {add}
      </div>
    );
  }

  return (
    <div className="flex flex-col pt-1" data-testid="list">
      {rows.map((row) => (
        <div
          key={row.id}
          role="button"
          tabIndex={0}
          onClick={() => onOpenRow(row.id)}
          onKeyDown={(e) => e.key === 'Enter' && onOpenRow(row.id)}
          className="flex min-h-[34px] cursor-pointer items-center gap-2 rounded-md px-1.5 hover:bg-hover"
          data-testid="list-row"
          data-row={row.id}
        >
          <span data-row-icon className="contents">
            {row.icon ? (
              <PageIcon icon={row.icon} size={16} />
            ) : (
              <FileText className="size-4 shrink-0 text-fg-subtle" />
            )}
          </span>
          <span
            className={cn('min-w-0 flex-1 truncate text-[14px]', !row.title && 'text-fg-subtle')}
          >
            {row.title || t('untitled')}
          </span>
          <div className="flex max-w-[60%] shrink-0 items-center gap-3 overflow-hidden text-[12px] text-fg-muted">
            {props.map((p) => (
              <div
                key={p.id}
                className="flex max-w-[200px] items-center truncate [&_*]:text-[12px]"
                title={p.name}
              >
                <ValueDisplay prop={p} row={row} members={members} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {more}
      {add}
    </div>
  );
}
