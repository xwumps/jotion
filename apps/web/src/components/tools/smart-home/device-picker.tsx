'use client';

import { SMART_DOMAINS, SMART_ENTITIES_MAX, type SmartEntityDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api-client';
import { Dialog, DialogContent } from '../../ui/dialog';
import { inputClass } from '../../ui/field';
import { Select } from '../../ui/select';
import { smartLook } from './tile';
import { smartProblem, useSmartCatalog, useSmartHomeSettings } from './use-smart-home';

/** So viele Treffer zeigt die Liste auf einmal; große Häuser haben tausende Einträge */
const SHOWN = 200;

/** Geräte aus Home Assistant auswählen: Suche nach Name und Raum, Filter nach Art */
export function DevicePicker({
  selected,
  onClose,
}: {
  selected: SmartEntityDto[];
  onClose: () => void;
}) {
  const t = useTranslations('smartHome');
  const catalog = useSmartCatalog();
  const { select } = useSmartHomeSettings();
  const [ids, setIds] = useState(() => selected.map((e) => e.id));
  const [search, setSearch] = useState('');
  const [domain, setDomain] = useState('');
  const all = useMemo(() => catalog.data?.entities ?? [], [catalog.data]);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = all.filter((e) => {
    const text = `${e.name} ${e.area ?? ''} ${t(`domains.${e.domain}`)} ${e.id}`.toLowerCase();
    return (!domain || e.domain === domain) && words.every((w) => text.includes(w));
  });
  const shown = hits.slice(0, SHOWN);
  const areas = [...new Set(shown.map((e) => e.area))].sort((a, b) =>
    a === null ? 1 : b === null ? -1 : a.localeCompare(b),
  );
  const domains = SMART_DOMAINS.filter((d) => all.some((e) => e.domain === d));
  const full = ids.length >= SMART_ENTITIES_MAX;
  const toggle = (id: string) =>
    setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : full ? l : [...l, id]));
  const problem = smartProblem(catalog.error);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('picker.title')}
        description={t('picker.hint')}
        className="top-[6vh] flex max-h-[88vh] max-w-[560px] flex-col [&>div]:flex [&>div]:min-h-0 [&>div]:flex-1 [&>div]:flex-col"
      >
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-fg-subtle" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('picker.search')}
              aria-label={t('picker.search')}
              className={cn(inputClass, 'pl-8')}
              data-testid="smart-search"
            />
          </label>
          <Select
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            aria-label={t('picker.kind')}
            className={cn(inputClass, 'w-[140px] shrink-0')}
            data-testid="smart-kind"
          >
            <option value="">{t('picker.allKinds')}</option>
            {domains.map((d) => (
              <option key={d} value={d}>
                {t(`domains.${d}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="-mx-2 mt-3 min-h-[200px] flex-1 overflow-y-auto px-2">
          {catalog.isLoading && <p className="py-8 text-center text-fg-subtle">{t('loading')}</p>}
          {catalog.error && (
            <p className="py-8 text-center text-[14px] text-fg-muted">
              {problem ? t(`problems.${problem}`) : errorMessage(catalog.error)}
            </p>
          )}
          {catalog.data && !hits.length && (
            <p className="py-8 text-center text-[14px] text-fg-subtle">{t('picker.none')}</p>
          )}
          {catalog.data && !catalog.data.rooms && (
            <p className="mb-2 text-[12.5px] text-fg-subtle">{t('picker.noRooms')}</p>
          )}
          {areas.map((area) => (
            <section key={area ?? ''} className="mb-2">
              {catalog.data?.rooms && (
                <h3 className="sticky top-0 bg-bg-elevated py-1.5 text-[12px] font-medium text-fg-muted">
                  {area ?? t('noRoom')}
                </h3>
              )}
              {shown
                .filter((e) => e.area === area)
                .map((e) => {
                  const on = ids.includes(e.id);
                  const { Icon } = smartLook(e);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={!on && full}
                      onClick={() => toggle(e.id)}
                      className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left hover:bg-hover disabled:opacity-50 touch:min-h-12"
                      data-testid="smart-option"
                      data-id={e.id}
                    >
                      <Icon className="size-4 shrink-0 text-fg-muted" />
                      <span className="min-w-0 flex-1 truncate text-[14px]">{e.name}</span>
                      <span className="shrink-0 text-[12px] text-fg-subtle">
                        {t(`domains.${e.domain}`)}
                      </span>
                      <span
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-md border',
                          on ? 'border-accent bg-accent text-white' : 'border-border',
                        )}
                      >
                        {on && <Check className="size-3.5" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
            </section>
          ))}
          {hits.length > SHOWN && (
            <p className="py-2 text-center text-[12.5px] text-fg-subtle">
              {t('picker.more', { count: hits.length - SHOWN })}
            </p>
          )}
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
          <span className="text-[13px] text-fg-muted" data-testid="smart-count">
            {t('picker.count', { count: ids.length, max: SMART_ENTITIES_MAX })}
          </span>
          <button
            type="button"
            disabled={select.isPending || !catalog.data}
            onClick={() =>
              select.mutate(
                ids.map((id) => ({
                  id,
                  favorite: selected.find((e) => e.id === id)?.favorite ?? false,
                })),
                { onSuccess: onClose },
              )
            }
            className="flex h-9 items-center rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            data-testid="smart-pick-save"
          >
            {t('picker.save')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
