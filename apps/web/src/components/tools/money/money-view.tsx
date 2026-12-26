'use client';

import {
  MONEY_CURRENCIES,
  parseAmount,
  type MoneyColor,
  type MoneyCurrency,
  type MoneyEntryDto,
} from '@jotion/shared';
import { Download, FileUp, Lock, MoreHorizontal, Plus, WalletCards } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { colorVars } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ui/menu';
import { Select } from '../../ui/select';
import { Segmented } from '../charts/segmented';
import { ToolPage } from '../tool-page';
import { EntryDialog } from './entry-dialog';
import { ImportDialog } from './import-dialog';
import { Overview } from './overview';
import { ACCOUNT_ICONS, AmountInput, field, primary } from './parts';
import { Plan } from './plan';
import { Save } from './save';
import { Stats } from './stats';
import { useMoney, useMoneyFormat, type MoneyApi } from './use-money';

const TABS = ['overview', 'plan', 'save', 'stats'] as const;
type Tab = (typeof TABS)[number];

/** Persönliches Haushaltsbuch: Überblick, Budgets und Wiederkehrendes, Sparen, Auswertung */
export function MoneyView({ ws }: { ws: string }) {
  const t = useTranslations('money');
  const api = useMoney(ws);
  const data = api.query.data;
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const [entry, setEntry] = useState<MoneyEntryDto | 'new' | 'transfer' | null>(null);
  const [importing, setImporting] = useState(false);
  const [chosen, setMonth] = useState<string | null>(null);
  const tab = TABS.find((x) => x === params.get('tab')) ?? 'overview';
  const month = chosen ?? data?.today.slice(0, 7) ?? '';

  return (
    <ToolPage
      ws={ws}
      id="money"
      actions={
        data?.ready && (
          <>
            <Menu>
              <MenuTrigger asChild>
                <IconButton className="size-8" aria-label={t('more')} data-testid="money-menu">
                  <MoreHorizontal />
                </IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem
                  icon={FileUp}
                  onSelect={() => setImporting(true)}
                  data-testid="money-import-open"
                >
                  {t('importOpen')}
                </MenuItem>
                <MenuItem
                  icon={Download}
                  onSelect={() => window.location.assign(`/api/workspaces/${ws}/money/export`)}
                  data-testid="money-export"
                >
                  {t('export')}
                </MenuItem>
              </MenuContent>
            </Menu>
            <button
              type="button"
              className={primary}
              onClick={() => setEntry('new')}
              data-testid="money-new"
            >
              <Plus />
              {t('entry')}
            </button>
          </>
        )
      }
    >
      {data && !data.ready && <Setup api={api} />}
      {data?.ready && (
        <>
          <div className="mb-5 flex max-sm:[&>div]:w-full">
            <Segmented<Tab>
              value={tab}
              options={TABS.map((x) => ({ value: x, label: t(`tabs.${x}`) }))}
              onChange={(v) => router.replace(v === 'overview' ? path : `${path}?tab=${v}`)}
              label={t('view')}
              testId="money-tab"
            />
          </div>
          {tab === 'overview' && (
            <Overview
              data={data}
              api={api}
              month={month}
              setMonth={setMonth}
              onEdit={setEntry}
              onTransfer={() => setEntry('transfer')}
            />
          )}
          {tab === 'plan' && <Plan data={data} api={api} />}
          {tab === 'save' && <Save data={data} api={api} />}
          {tab === 'stats' && (
            <Stats data={data} api={api} month={month} setMonth={setMonth} onEdit={setEntry} />
          )}
          <Private />
          {entry && (
            <EntryDialog data={data} api={api} entry={entry} onClose={() => setEntry(null)} />
          )}
          {importing && <ImportDialog data={data} api={api} onClose={() => setImporting(false)} />}
        </>
      )}
    </ToolPage>
  );
}

function Private() {
  const t = useTranslations('money');
  return (
    <p className="mt-10 flex items-center justify-center gap-1.5 text-center text-[12px] text-fg-subtle">
      <Lock className="size-3.5 shrink-0" />
      {t('private')}
    </p>
  );
}

const START: { kind: 'cash' | 'bank' | 'savings'; color: MoneyColor }[] = [
  { kind: 'cash', color: 'orange' },
  { kind: 'bank', color: 'blue' },
  { kind: 'savings', color: 'pink' },
];

/** Erster Besuch: Währung und was gerade da ist, mehr braucht es nicht */
function Setup({ api }: { api: MoneyApi }) {
  const t = useTranslations('money');
  const locale = useLocale() === 'en' ? 'en' : 'de';
  const [currency, setCurrency] = useState<MoneyCurrency>('EUR');
  const fmt = useMoneyFormat(currency);
  const [text, setText] = useState({ cash: '', bank: '', savings: '' });
  const values = START.map((a) => (text[a.kind].trim() ? parseAmount(text[a.kind]) : 0));
  const valid = values.every((v) => v !== null);
  return (
    <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-[var(--cb-green)] text-[var(--c-green)]">
        <WalletCards className="size-8" />
      </span>
      <h2 className="mt-5 text-[20px] font-semibold tracking-tight">{t('setupTitle')}</h2>
      <p className="mx-auto mt-1.5 max-w-[420px] text-balance text-[15px] text-fg-muted">
        {t('setupText')}
      </p>
      <form
        method="post"
        className="mt-6 flex w-full max-w-[380px] flex-col gap-2.5 text-left"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || api.busy) return;
          api.setup({
            currency,
            locale,
            accounts: START.map((a, i) => ({
              ...a,
              name: t(`accountKinds.${a.kind}`),
              balance: values[i]!,
            })),
          });
        }}
        data-testid="money-setup"
      >
        {START.map((a) => {
          const Icon = ACCOUNT_ICONS[a.kind];
          const tint = colorVars(a.color);
          return (
            <label
              key={a.kind}
              className="flex items-center gap-3 rounded-2xl border border-border p-2.5 pl-3"
            >
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                style={{ background: tint.bg, color: tint.fg }}
              >
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px]">
                {t(`accountKinds.${a.kind}`)}
              </span>
              <span className="w-[130px]">
                <AmountInput
                  value={text[a.kind]}
                  onChange={(v) => setText({ ...text, [a.kind]: v })}
                  symbol={fmt.symbol}
                  placeholder="0"
                  data-testid={`money-setup-${a.kind}`}
                />
              </span>
            </label>
          );
        })}
        <div className="mt-2 flex items-center justify-between gap-3">
          <Select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as MoneyCurrency)}
            className={`${field} !w-[110px]`}
            aria-label={t('currency')}
            data-testid="money-currency"
          >
            {MONEY_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <button
            type="submit"
            className={primary}
            disabled={!valid || api.busy}
            data-testid="money-setup-save"
          >
            {t('start')}
          </button>
        </div>
      </form>
      <Private />
    </div>
  );
}
