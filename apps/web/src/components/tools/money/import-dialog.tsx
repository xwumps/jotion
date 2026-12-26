'use client';

import {
  guessCategory,
  guessMoneyMapping,
  mapMoneyRows,
  MAX_MONEY_IMPORT,
  MONEY_DATE_ORDERS,
  readMoneyCsv,
  type MoneyCsvMapping,
  type MoneyDto,
  type MoneyImportDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { FileUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { apiPost, errorMessage } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';
import { Dialog, DialogContent } from '../../ui/dialog';
import { FormError } from '../../ui/field';
import { Select } from '../../ui/select';
import { AccountSelect, defaultAccount, field, Labeled, primary } from './parts';
import { byId, useMoneyFormat, type MoneyApi } from './use-money';

const COLUMNS = ['day', 'amount', 'credit', 'payee', 'note'] as const;
const SHOWN = 200;

/** Ältere Banken liefern Windows-1252 statt UTF-8 */
async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  const text = new TextDecoder().decode(bytes);
  return text.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : text;
}

/** Kontoauszug: Datei wählen, Spalten prüfen, Dubletten sehen, einlesen */
export function ImportDialog({
  data,
  api,
  onClose,
}: {
  data: MoneyDto;
  api: MoneyApi;
  onClose: () => void;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [accountId, setAccount] = useState(() => defaultAccount(data));
  const [csv, setCsv] = useState<{ name: string; rows: string[][] } | null>(null);
  const [map, setMap] = useState<MoneyCsvMapping | null>(null);
  /** Von Hand umgeschaltete Zeilen (Kennung zu an oder aus) */
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => (csv && map ? mapMoneyRows(csv.rows, map) : null), [csv, map]);
  const rows = useMemo(
    () =>
      (parsed?.rows.slice(0, MAX_MONEY_IMPORT) ?? []).map((r) => ({
        ...r,
        categoryId: guessCategory(r.note, data, r.amount < 0 ? 'expense' : 'income'),
      })),
    [parsed, data],
  );
  const url = `/workspaces/${api.ws}/money/import`;
  const check = useQuery({
    queryKey: [...qk.money(api.ws), 'import', accountId, csv?.name, map],
    queryFn: () => apiPost<MoneyImportDto>(url, { accountId, rows, dryRun: true }),
    enabled: rows.length > 0,
    gcTime: 0,
  });
  const states = check.data?.states;
  const on = (i: number) =>
    !!states && states[i] !== 'duplicate' && (chosen[rows[i]!.key] ?? states[i] === 'new');
  const selected = rows.filter((_, i) => on(i));
  const count = (s: string) => states?.filter((x) => x === s).length ?? 0;
  const header = csv && map ? (map.header >= 0 ? csv.rows[map.header]! : []) : [];
  const width = csv ? Math.max(...csv.rows.slice(0, 60).map((r) => r.length), 0) : 0;

  const load = async (file: File | undefined) => {
    if (!file) return;
    const table = readMoneyCsv(await readText(file));
    setCsv({ name: `${file.name}-${file.size}-${file.lastModified}`, rows: table });
    setMap(guessMoneyMapping(table));
    setChosen({});
  };
  const save = async () => {
    setBusy(true);
    try {
      const { created } = await apiPost<MoneyImportDto>(url, { accountId, rows: selected });
      toast(t('imported', { count: created }));
      void api.refresh();
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('importTitle')}
        description={t('importHint')}
        className="top-[5vh] flex max-h-[90dvh] max-w-[680px] flex-col [&>div:last-child]:min-h-0 [&>div:last-child]:overflow-y-auto"
        data-testid="money-import"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected.length && !busy) void save();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Labeled label={t('importAccount')}>
              <AccountSelect
                data={data}
                value={accountId}
                onChange={setAccount}
                label={t('importAccount')}
                testId="money-import-account"
              />
            </Labeled>
            <Labeled label={t('importFile')}>
              <span
                className={cn(
                  field,
                  'relative flex cursor-pointer items-center gap-2 focus-within:border-accent',
                )}
              >
                <FileUp className="size-4 shrink-0 text-fg-muted" aria-hidden />
                <span className="truncate">{t(csv ? 'otherFile' : 'chooseFile')}</span>
                <input
                  type="file"
                  accept=".csv,.txt,.tsv,text/csv"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  onChange={(e) => void load(e.target.files?.[0])}
                  data-testid="money-import-file"
                />
              </span>
            </Labeled>
          </div>
          {csv && map && (
            <>
              <fieldset className="grid grid-cols-2 gap-3 rounded-xl bg-hover p-3 sm:grid-cols-3">
                {COLUMNS.map((c) => (
                  <Labeled key={c} label={t(`columns.${c}`)}>
                    <Select
                      value={map[c] ?? ''}
                      onChange={(e) =>
                        setMap({
                          ...map,
                          [c]: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className={field}
                      aria-label={t(`columns.${c}`)}
                      data-testid={`money-column-${c}`}
                    >
                      <option value="">{t('noColumn')}</option>
                      {Array.from({ length: width }, (_, i) => (
                        <option key={i} value={i}>
                          {header[i] || t('column', { n: i + 1 })}
                        </option>
                      ))}
                    </Select>
                  </Labeled>
                ))}
                <Labeled label={t('dateOrder')}>
                  <Select
                    value={map.order}
                    onChange={(e) =>
                      setMap({ ...map, order: e.target.value as MoneyCsvMapping['order'] })
                    }
                    className={field}
                    aria-label={t('dateOrder')}
                  >
                    {MONEY_DATE_ORDERS.map((o) => (
                      <option key={o} value={o}>
                        {t(`dateOrders.${o}`)}
                      </option>
                    ))}
                  </Select>
                </Labeled>
              </fieldset>
              {!rows.length && <FormError>{t('importNothing')}</FormError>}
              {check.error && <FormError>{errorMessage(check.error)}</FormError>}
              {states && rows.length > 0 && (
                <>
                  <p className="text-[13px] text-fg-muted" data-testid="money-import-summary">
                    {[
                      t('importNew', { count: count('new') }),
                      count('duplicate') && t('importDuplicate', { count: count('duplicate') }),
                      count('similar') && t('importSimilar', { count: count('similar') }),
                      parsed!.skipped && t('importSkipped', { count: parsed!.skipped }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <ul className="flex flex-col text-[13px]">
                    {rows.slice(0, SHOWN).map((r, i) => (
                      <li key={r.key} className="border-t border-border">
                        <label
                          className={cn(
                            'flex min-h-9 items-center gap-2.5 py-1 touch:min-h-11',
                            states[i] === 'duplicate' && 'opacity-50',
                          )}
                          data-testid="money-import-row"
                          data-state={states[i]}
                        >
                          <input
                            type="checkbox"
                            checked={on(i)}
                            disabled={states[i] === 'duplicate'}
                            onChange={(e) => setChosen({ ...chosen, [r.key]: e.target.checked })}
                            className="size-4 shrink-0 accent-[var(--accent)]"
                          />
                          <span className="w-[52px] shrink-0 text-fg-muted">
                            {fmt.dayShort(r.day)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{r.note || t('entry')}</span>
                            <span className="block truncate text-[12px] text-fg-muted">
                              {states[i] === 'new'
                                ? (byId(data.categories, r.categoryId)?.name ?? t('noCategory'))
                                : t(`states.${states[i]!}`)}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums">{fmt.signed(r.amount)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {rows.length > SHOWN && (
                    <p className="text-[12px] text-fg-muted">
                      {t('importMore', { count: rows.length - SHOWN })}
                    </p>
                  )}
                </>
              )}
              <div className="sticky bottom-0 flex justify-end bg-bg-elevated pt-2">
                <button
                  type="submit"
                  className={primary}
                  disabled={!selected.length || busy}
                  data-testid="money-import-save"
                >
                  {t('importButton', { count: selected.length })}
                </button>
              </div>
            </>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
