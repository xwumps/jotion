'use client';

import type { CalculationResultDto, GroupBy, RowDto } from '@jotion/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useMemo, type ComponentProps } from 'react';
import { apiPost } from '@/lib/api-client';
import { TableView } from '../table-view';
import { dbKeys, timeZone } from '../use-database';
import { useGroupLabels } from './board-view';
import {
  buildGroups,
  countsByKey,
  useGroupCounts,
  useGroupRows,
  valueForGroup,
  type GroupInfo,
} from './use-views';

type TableProps = ComponentProps<typeof TableView>;
type Props = Omit<
  TableProps,
  | 'rows'
  | 'total'
  | 'hasNextPage'
  | 'fetchNextPage'
  | 'loading'
  | 'calculations'
  | 'newRowValues'
  | 'compact'
> & { search: string };

/** Tabelle mit Gruppierung wie in Notion: einklappbare Abschnitte, je eine Tabelle mit Fußzeile. */
export function GroupedTable(props: Props) {
  const { db, view, search, ctx, actions } = props;
  const locale = useLocale();
  const labels = useGroupLabels();
  const by = view.config.groupBy!;
  const prop = db.properties.find((p) => p.id === by.propertyId)!;
  const counts = useGroupCounts(db, view, search);
  const groups = buildGroups(
    prop,
    by,
    countsByKey(counts.data),
    ctx.members,
    locale,
    labels,
  ).filter((g) => !g.hidden);
  const toggle = (key: string) => {
    const collapsed = by.collapsed.includes(key)
      ? by.collapsed.filter((k) => k !== key)
      : [...by.collapsed, key];
    actions.updateView.mutate({
      id: view.id,
      config: { groupBy: { ...by, collapsed } as GroupBy },
    });
  };
  return (
    <div className="flex flex-col gap-4 pt-2" data-testid="table-groups">
      {groups.map((g) => {
        const open = !by.collapsed.includes(g.key);
        return (
          <div key={g.key} data-testid="view-group" data-group={g.key}>
            <button
              type="button"
              onClick={() => toggle(g.key)}
              aria-expanded={open}
              className="mb-1 flex h-8 items-center gap-1.5 rounded-md px-1 text-[14px] font-medium hover:bg-hover"
              data-testid="group-toggle"
            >
              {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              <span>{g.label}</span>
              <span className="text-[12px] font-normal text-fg-subtle" data-testid="group-count">
                {g.count}
              </span>
            </button>
            {open && <GroupSection {...props} group={g} />}
          </div>
        );
      })}
    </div>
  );
}

function GroupSection({ group, search, ...props }: Props & { group: GroupInfo }) {
  const { db, view } = props;
  const q = useGroupRows(db, view, search, group.key, undefined);
  const rows: RowDto[] = useMemo(() => q.data?.pages.flatMap((p) => p.rows) ?? [], [q.data]);
  const has = Object.keys(view.config.calculations ?? {}).length > 0;
  const calc = useQuery({
    queryKey: [
      ...dbKeys.calc(db.dataId),
      db.id,
      view.id,
      'table-group',
      group.key,
      search,
      view.config,
    ],
    enabled: has && !db.sourceMissing,
    queryFn: () =>
      apiPost<CalculationResultDto>(`/databases/${db.id}/calculate`, {
        viewId: view.id,
        search: search || undefined,
        timeZone: timeZone(),
        group: group.key,
      }),
    placeholderData: (prev) => prev,
  });
  const prop = db.properties.find((p) => p.id === view.config.groupBy?.propertyId);
  const value = prop && prop.type !== 'title' ? valueForGroup(prop, group.key) : undefined;
  return (
    <TableView
      {...props}
      rows={rows}
      total={group.count}
      hasNextPage={Boolean(q.hasNextPage)}
      fetchNextPage={() => void q.fetchNextPage()}
      loading={q.isFetching}
      calculations={calc.data ?? {}}
      newRowValues={prop && value !== undefined ? { [prop.id]: value } : undefined}
      compact
    />
  );
}
