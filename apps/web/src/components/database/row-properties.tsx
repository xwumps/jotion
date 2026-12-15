'use client';

import {
  isEmptyValue,
  type CreatablePropertyType,
  type DatabaseDto,
  type PageVisibility,
  type PropertyDto,
  type RowTemplateDto,
} from '@jotion/shared';
import { ChevronDown, Eye, EyeOff, MessageSquare, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { cn } from '@jotion/ui';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '../ui/menu';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { ValueEditor } from './cells';
import { TypeList } from './property-menu';
import { PROPERTY_ICONS } from './property-meta';
import { orderedProperties } from './table-view';
import { useDatabase, useDatabaseActions, useMembers, useRow } from './use-database';

const VISIBILITIES: PageVisibility[] = ['show', 'hide_empty', 'hide'];

/** Hinweis auf einer leeren Zeilenseite: Enter für eine leere Seite oder eine Vorlage anlegen. */
export function RowEmptyHint({
  databaseId,
  workspaceId,
}: {
  databaseId: string;
  workspaceId: string;
}) {
  const t = useTranslations('database.row');
  const tt = useTranslations('templates');
  const router = useRouter();
  const create = useMutation({
    mutationFn: () =>
      apiPost<RowTemplateDto>(`/databases/${databaseId}/templates`, {
        title: tt('newTemplateTitle'),
      }),
    onSuccess: (tpl) => router.push(pageHref(workspaceId, tpl.id)),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <>
      {t('emptyHint')}{' '}
      <button
        type="button"
        onClick={() => !create.isPending && create.mutate()}
        aria-busy={create.isPending || undefined}
        className="rounded px-0.5 underline decoration-fg-subtle/50 underline-offset-2 hover:bg-hover hover:text-fg-muted"
        data-testid="empty-hint-template"
      >
        {t('emptyTemplate')}
      </button>
    </>
  );
}

/** Properties-Bereich einer Zeile (über dem Editor, in der Seitenansicht und im Peek). */
export function RowProperties({
  databaseId,
  rowId,
  editable,
  onComment,
}: {
  databaseId: string;
  rowId: string;
  editable: boolean;
  /** Öffnet die Kommentare der Seite ("Kommentar hinzufügen" unter den Eigenschaften) */
  onComment?: () => void;
}) {
  const db = useDatabase(databaseId);
  if (!db.data) return null;
  return (
    <RowPropertiesInner db={db.data} rowId={rowId} editable={editable} onComment={onComment} />
  );
}

function RowPropertiesInner({
  db,
  rowId,
  editable,
  onComment,
}: {
  db: DatabaseDto;
  rowId: string;
  editable: boolean;
  onComment?: () => void;
}) {
  const t = useTranslations('database');
  const row = useRow(db, rowId);
  const members = useMembers(db.workspaceId);
  const actions = useDatabaseActions(db);
  const [expanded, setExpanded] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  if (!row.data) return <div className="min-h-[40px]" aria-busy="true" />;
  const props = orderedProperties(db, db.views[0]?.config ?? ({ properties: [] } as never)).filter(
    (p) => p.type !== 'title',
  );
  const canEditSchema = editable && db.canEdit && !db.locked;
  const ctx = {
    workspaceId: db.workspaceId,
    members: members.data ?? [],
    actions,
    editable: editable && db.canEdit,
    interactive: db.canInteract,
  };
  const values = row.data.values;
  const isHidden = (p: PropertyDto) =>
    p.pageVisibility === 'hide' ||
    (p.pageVisibility === 'hide_empty' && isEmptyValue(p.type, values[p.id]));
  const shown = props.filter((p) => !isHidden(p));
  const hidden = props.filter(isHidden);
  const list = expanded ? [...shown, ...hidden] : shown;

  const addProperty = (type: CreatablePropertyType) => {
    setAddOpen(false);
    actions.createProperty.mutate({
      name: t(`types.${type}`),
      type,
      viewId: db.views[0]?.id,
      afterPropertyId: props.at(-1)?.id ?? null,
    });
  };

  return (
    <section
      aria-label={t('row.properties')}
      className="mb-3 mt-1 flex flex-col border-b border-border pb-3"
      data-testid="row-properties"
    >
      {list.map((p) => {
        const Icon = PROPERTY_ICONS[p.type];
        const label = (
          <>
            <Icon className="size-4 shrink-0 opacity-70" />
            <span className="truncate">{p.name}</span>
            {p.pageVisibility !== 'show' && (
              <EyeOff
                className="ml-auto size-3.5 shrink-0 opacity-60"
                aria-label={t(`row.visibility.${p.pageVisibility}`)}
              />
            )}
          </>
        );
        return (
          <div
            key={p.id}
            className="flex min-h-[34px] items-start gap-1"
            data-testid="row-property"
            data-row-property={p.name}
          >
            {canEditSchema ? (
              <Menu>
                <MenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-[32px] w-[160px] shrink-0 items-center gap-1.5 rounded-md px-1 text-left text-[14px] text-fg-muted hover:bg-hover"
                    data-testid="row-property-label"
                  >
                    {label}
                  </button>
                </MenuTrigger>
                <MenuContent align="start" className="w-[240px]">
                  <MenuLabel>{t('row.visibility.title')}</MenuLabel>
                  {VISIBILITIES.map((v) => (
                    <MenuItem
                      key={v}
                      icon={v === 'show' ? Eye : EyeOff}
                      onSelect={() =>
                        actions.updateProperty.mutate({ id: p.id, pageVisibility: v })
                      }
                      data-testid={`visibility-${v}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        {t(`row.visibility.${v}`)}
                        {p.pageVisibility === v && <span className="text-fg-subtle">✓</span>}
                      </span>
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            ) : (
              <div className="flex h-[32px] w-[160px] shrink-0 items-center gap-1.5 px-1 text-[14px] text-fg-muted">
                {label}
              </div>
            )}
            <div className="min-w-0 flex-1 [&_.jt-num]:ml-0">
              <ValueEditor prop={p} row={row.data} ctx={ctx} variant="panel" />
            </div>
          </div>
        );
      })}
      {hidden.length > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex h-[32px] w-fit items-center gap-1.5 rounded-md px-1 text-[14px] text-fg-subtle hover:bg-hover"
          aria-expanded={expanded}
          data-testid="more-properties"
        >
          <ChevronDown className={cn('size-4 transition-transform', !expanded && '-rotate-90')} />
          {expanded
            ? t('row.hideMore', { count: hidden.length })
            : t('row.showMore', { count: hidden.length })}
        </button>
      )}
      {canEditSchema && (
        <Popover open={addOpen} onOpenChange={setAddOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex h-[32px] w-fit items-center gap-1.5 rounded-md px-1 text-[14px] text-fg-subtle hover:bg-hover"
              data-testid="row-add-property"
            >
              <Plus className="size-4" />
              {t('table.addProperty')}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[240px] p-0" align="start">
            <div className="px-3 pt-2 text-[12px] font-medium text-fg-subtle">
              {t('table.propertyType')}
            </div>
            <TypeList
              onPick={(type) => {
                // Relation, Rollup und Formel brauchen Einstellungen: dafür ist die Tabelle da
                if (type === 'relation' || type === 'rollup' || type === 'formula') return;
                addProperty(type);
              }}
              simpleOnly
            />
          </PopoverContent>
        </Popover>
      )}
      {onComment && (
        <button
          type="button"
          onClick={onComment}
          className="mt-1 flex h-[32px] w-fit items-center gap-1.5 rounded-md px-1 text-[14px] text-fg-subtle hover:bg-hover"
          data-testid="row-add-comment"
        >
          <MessageSquare className="size-4" />
          {t('row.addComment')}
        </button>
      )}
    </section>
  );
}
