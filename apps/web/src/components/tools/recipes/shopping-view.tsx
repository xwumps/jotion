'use client';

import {
  DEPARTMENTS,
  formatParts,
  parseIngredient,
  type Department,
  type ShoppingItemDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Apple,
  Beef,
  Candy,
  Check,
  ChevronDown,
  Croissant,
  CupSoda,
  Milk,
  MoreHorizontal,
  Package,
  Plus,
  ShoppingBasket,
  Snowflake,
  Soup,
  SprayCan,
  Trash2,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { errorMessage } from '@/lib/api-client';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Select } from '../../ui/select';
import { ghostButton, primaryButton, RecipesShell } from './recipes-shell';
import { CheckCircle } from './to-shopping-dialog';
import { useShopping, useShoppingActions } from './use-recipes';

type Actions = ReturnType<typeof useShoppingActions>;
const DEPARTMENT_ICONS: Record<Department, LucideIcon> = {
  produce: Apple,
  bakery: Croissant,
  meat: Beef,
  dairy: Milk,
  pantry: Wheat,
  spices: Soup,
  sweets: Candy,
  frozen: Snowflake,
  drinks: CupSoda,
  household: SprayCan,
  other: Package,
};

/** "2 l Milch, 6 Eier" in Name und Menge; Zahlen mit Komma bleiben zusammen */
const parseItems = (text: string) =>
  text
    .split(/\n|;|,(?!\d)/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((line) => {
      const i = parseIngredient(line);
      return {
        name: (i.note ? `${i.name} (${i.note})` : i.name).slice(0, 200),
        parts: i.amount ? [{ amount: i.max ?? i.amount, unit: i.unit }] : [],
      };
    });

export function ShoppingView({ ws }: { ws: string }) {
  const t = useTranslations('recipes');
  const { query, items } = useShopping(ws);
  const actions = useShoppingActions(ws);
  const [editing, setEditing] = useState<ShoppingItemDto | null>(null);
  const [showDone, setShowDone] = useState(true);
  const open = items?.filter((i) => !i.done) ?? [];
  const done = items?.filter((i) => i.done) ?? [];
  const total = open.length + done.length;
  const row = (item: ShoppingItemDto) => (
    <Row
      key={item.id}
      item={item}
      onToggle={() => actions.update.mutate({ id: item.id, done: !item.done })}
      onEdit={() => setEditing(item)}
    />
  );
  return (
    <RecipesShell ws={ws} tab="shopping">
      <div className="mx-auto max-w-[680px]">
        <AddItem actions={actions} />
        {query.isError && (
          <p className="mt-6 text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
        )}
        {items && total > 0 && (
          <div className="mt-4 flex items-center gap-3 px-1">
            <span
              className="h-2 flex-1 overflow-hidden rounded-full bg-active"
              role="progressbar"
              aria-label={t('shoppingProgress')}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={done.length}
            >
              <span
                className="block h-full rounded-full bg-[var(--app)] transition-[width] duration-500"
                style={{ width: `${(done.length / total) * 100}%` }}
              />
            </span>
            <span className="text-[13px] tabular-nums text-fg-muted" data-testid="shopping-count">
              {t('shoppingDone', { done: done.length, total })}
            </span>
          </div>
        )}
        {items && !open.length && (
          <div
            className="flex flex-col items-center py-14 text-center"
            data-testid="shopping-empty"
          >
            <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--app)_18%,transparent)] text-[var(--app)]">
              {done.length ? <Check className="size-8" /> : <ShoppingBasket className="size-8" />}
            </span>
            <h2 className="text-[18px] font-semibold">
              {t(done.length ? 'shoppingAllDone' : 'shoppingEmptyTitle')}
            </h2>
            {!done.length && (
              <p className="mt-1.5 max-w-[380px] text-balance text-[15px] text-fg-muted">
                {t('shoppingEmpty')}
              </p>
            )}
          </div>
        )}
        <div className="mt-5 flex flex-col gap-5" data-testid="shopping-open">
          {DEPARTMENTS.map((dep) => {
            const here = open.filter((i) => i.department === dep);
            if (!here.length) return null;
            const Icon = DEPARTMENT_ICONS[dep];
            return (
              <section key={dep} data-testid={`shopping-${dep}`}>
                <h2 className="mb-1.5 flex items-center gap-2 px-1 text-[14px] font-semibold text-fg-muted">
                  <Icon className="size-4 text-[var(--app)]" aria-hidden />
                  {t(`departments.${dep}`)}
                </h2>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-bg-elevated">
                  {here.map(row)}
                </ul>
              </section>
            );
          })}
        </div>
        {done.length > 0 && (
          <section className="mt-8" data-testid="shopping-done">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <button
                type="button"
                aria-expanded={showDone}
                onClick={() => setShowDone(!showDone)}
                className="flex h-9 items-center gap-1.5 text-[14px] font-semibold text-fg-muted touch:h-11"
              >
                <ChevronDown
                  className={cn('size-4 transition-transform', !showDone && '-rotate-90')}
                  aria-hidden
                />
                {t('done', { count: done.length })}
              </button>
              <button
                type="button"
                onClick={() => actions.clearDone.mutate()}
                className="h-9 rounded-lg px-2.5 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
                data-testid="shopping-clear"
              >
                {t('clearDone')}
              </button>
            </div>
            {showDone && (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {done.map(row)}
              </ul>
            )}
          </section>
        )}
      </div>
      {editing && <ItemDialog item={editing} actions={actions} onClose={() => setEditing(null)} />}
    </RecipesShell>
  );
}

function AddItem({ actions }: { actions: Actions }) {
  const t = useTranslations('recipes');
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        const items = parseItems(text);
        if (!items.length) return;
        setText('');
        // Feld bleibt offen, damit man gleich weiterschreiben kann
        input.current?.focus();
        actions.add.mutate({ items }, { onError: () => setText((now) => now || text) });
      }}
      className="sticky top-2 z-10 flex items-center gap-1.5 rounded-2xl border border-border bg-bg-elevated p-1.5 shadow-popover focus-within:border-[color-mix(in_srgb,var(--app)_60%,var(--border))]"
    >
      <input
        ref={input}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('shoppingAdd')}
        aria-label={t('shoppingAdd')}
        autoComplete="off"
        enterKeyHint="done"
        maxLength={2000}
        className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-fg-subtle"
        data-testid="shopping-add"
      />
      <button
        type="submit"
        disabled={!text.trim()}
        aria-label={t('addOne')}
        className={cn(primaryButton, 'size-11 px-0 [&_svg]:size-5')}
        data-testid="shopping-add-save"
      >
        <Plus />
      </button>
    </form>
  );
}

function Row({
  item,
  onToggle,
  onEdit,
}: {
  item: ShoppingItemDto;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const amount = formatParts(item.parts, locale);
  return (
    <li
      className="flex items-center"
      data-testid="shopping-item"
      data-name={item.name}
      data-done={item.done}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        onClick={onToggle}
        className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 pl-3.5 text-left active:bg-hover"
        data-testid="shopping-toggle"
      >
        <CheckCircle on={item.done} large />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block text-[17px] leading-snug [overflow-wrap:anywhere]',
              item.done && 'text-fg-subtle line-through',
            )}
          >
            {item.name}
          </span>
          {item.done && item.doneBy && (
            <span className="block text-[12px] text-fg-subtle">
              {t('doneBy', { name: item.doneBy })}
            </span>
          )}
          {!item.done && item.recipes.length > 0 && (
            <span className="block truncate text-[12px] text-fg-muted">
              {item.recipes.map((r) => r.title).join(', ')}
            </span>
          )}
        </span>
        {amount && (
          <span
            className={cn(
              'shrink-0 text-[15px] font-semibold tabular-nums',
              item.done && 'font-normal text-fg-subtle',
            )}
            data-testid="shopping-amount"
          >
            {amount}
          </span>
        )}
      </button>
      <IconButton
        className="mx-1 size-9 touch:size-11"
        aria-label={t('itemEdit', { name: item.name })}
        onClick={onEdit}
        data-testid="shopping-edit"
      >
        <MoreHorizontal />
      </IconButton>
    </li>
  );
}

function ItemDialog({
  item,
  actions,
  onClose,
}: {
  item: ShoppingItemDto;
  actions: Actions;
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const before = [formatParts(item.parts, locale), item.name].filter(Boolean).join(' ');
  const [text, setText] = useState(before);
  const [department, setDepartment] = useState(item.department);
  const save = () => {
    const value = text.trim();
    if (!value) return;
    // Zwei Mengen nebeneinander ("200 g + 2 EL") lassen sich nicht zurücklesen: nur neu Getipptes zählt
    const next = value === before ? {} : parseItems(value.replace(/\n|;|,(?!\d)/g, ' '))[0];
    const moved = department === item.department ? {} : { department };
    if (Object.keys({ ...next, ...moved }).length)
      actions.update.mutate({ id: item.id, ...next, ...moved });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('itemTitle')} className="max-w-[400px]" data-testid="shopping-dialog">
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="flex flex-col gap-4"
        >
          <Field
            label={t('itemText')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
            className="touch:h-11 touch:text-[16px]"
            data-testid="shopping-item-text"
          />
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-fg-muted">
              {t('department')}
            </span>
            <Select
              value={department}
              onChange={(e) => setDepartment(e.target.value as Department)}
              className={inputClass}
              data-testid="shopping-item-department"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {t(`departments.${d}`)}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              className={cn(ghostButton, 'text-[var(--c-red)]')}
              onClick={() => {
                actions.remove.mutate(item.id);
                onClose();
              }}
              data-testid="shopping-item-remove"
            >
              <Trash2 />
              {t('itemRemove')}
            </button>
            <button type="submit" className={primaryButton} data-testid="shopping-item-save">
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
