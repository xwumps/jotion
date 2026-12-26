'use client';

import {
  CONTACT_COLORS,
  CONTACT_LABELS,
  isBirthday,
  type ContactColor,
  type ContactDto,
  type ContactEntry,
  type ContactLabel,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Plus, SmilePlus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { contactColor } from '@/lib/contacts';
import { isTouchDevice } from '@/lib/touch';
import { IconPicker } from '../../page/icon-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Select } from '../../ui/select';
import { ContactAvatar } from './contact-avatar';
import type { ContactActions } from './use-contacts';

export const primaryButton =
  'flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-11 [&_svg]:size-4';
const labelClass = 'mb-1 block text-[12px] font-medium text-fg-muted';

type ListKey = 'phones' | 'emails' | 'addresses';
const FIRST: Record<ListKey, ContactLabel> = {
  phones: 'mobile',
  emails: 'home',
  addresses: 'home',
};
/** Handynummern gibt es nur bei Telefonen */
const labelsFor = (key: ListKey) =>
  CONTACT_LABELS.filter((l) => key === 'phones' || l !== 'mobile');

/** Kontakt anlegen oder ändern; nur der Name ist Pflicht */
export function ContactDialog({
  ws,
  contact,
  name: givenName = '',
  groups: known,
  actions,
  onSaved,
  onClose,
}: {
  ws: string;
  contact: ContactDto | null;
  name?: string;
  /** Vorhandene Gruppen als Vorschlag */
  groups: string[];
  actions: ContactActions;
  onSaved: (c: ContactDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('contacts');
  const locale = useLocale();
  const [name, setName] = useState(contact?.name ?? givenName);
  const [nickname, setNickname] = useState(contact?.nickname ?? '');
  const [lists, setLists] = useState<Record<ListKey, ContactEntry[]>>(() => ({
    phones: contact?.phones ?? [{ label: 'mobile', value: '' }],
    emails: contact?.emails ?? [],
    addresses: contact?.addresses ?? [],
  }));
  const b = contact?.birthday;
  const [day, setDay] = useState(b ? String(Number(b.slice(-2))) : '');
  const [month, setMonth] = useState(b ? b.slice(-5, -3) : '');
  const [year, setYear] = useState(b && !b.startsWith('-') ? b.slice(0, 4) : '');
  const [groups, setGroups] = useState(contact?.groups ?? []);
  const [group, setGroup] = useState('');
  const [color, setColor] = useState<ContactColor | null>(contact?.color ?? null);
  const [icon, setIcon] = useState(contact?.icon ?? null);
  const { create, update } = actions;
  const busy = create.isPending || update.isPending;

  const noDate = !day && !month && !year;
  const birthday = noDate ? null : `${year || '-'}-${month}-${day.padStart(2, '0')}`;
  const dateOk = birthday === null || isBirthday(birthday);

  const addGroup = (raw: string) => {
    const g = raw.trim();
    if (g && !groups.some((x) => x.toLowerCase() === g.toLowerCase())) setGroups([...groups, g]);
    setGroup('');
  };
  const submit = () => {
    if (!name.trim() || !dateOk || busy) return;
    const g = group.trim();
    const values = {
      name: name.trim(),
      nickname: nickname.trim() || null,
      phones: lists.phones.filter((e) => e.value.trim()),
      emails: lists.emails.filter((e) => e.value.trim()),
      addresses: lists.addresses.filter((e) => e.value.trim()),
      birthday,
      // Getippt, aber nicht mit Enter bestätigt: gehört trotzdem dazu
      groups: g ? [...groups, g] : groups,
      color,
      icon,
    };
    if (contact) update.mutate({ id: contact.id, ...values }, { onSuccess: onSaved });
    else create.mutate(values, { onSuccess: onSaved });
  };

  const list = (key: ListKey) => {
    const rows = lists[key];
    const set = (next: ContactEntry[]) => setLists((l) => ({ ...l, [key]: next }));
    const put = (i: number, patch: Partial<ContactEntry>) =>
      set(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
    return (
      <div>
        {rows.length > 0 && <span className={labelClass}>{t(key)}</span>}
        <ul className="flex flex-col gap-1.5">
          {rows.map((r, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <Select
                value={r.label}
                onChange={(e) => put(i, { label: e.target.value as ContactLabel })}
                aria-label={t('label')}
                className="h-9 w-[92px] shrink-0 rounded-lg border border-border px-2 text-[13px] text-fg-muted touch:h-11"
              >
                {labelsFor(key).map((l) => (
                  <option key={l} value={l}>
                    {t(`labels.${l}`)}
                  </option>
                ))}
              </Select>
              {key === 'addresses' ? (
                <textarea
                  value={r.value}
                  onChange={(e) => put(i, { value: e.target.value })}
                  rows={2}
                  maxLength={500}
                  placeholder={t('addressPlaceholder')}
                  aria-label={t(key)}
                  className={cn(inputClass, 'h-auto min-w-0 resize-none py-1.5 touch:text-[16px]')}
                  data-testid={`contact-${key}-${i}`}
                />
              ) : (
                <input
                  type={key === 'phones' ? 'tel' : 'email'}
                  value={r.value}
                  onChange={(e) => put(i, { value: e.target.value })}
                  maxLength={key === 'phones' ? 100 : 254}
                  placeholder={key === 'phones' ? '+49 …' : 'alex@example.com'}
                  aria-label={t(key)}
                  autoComplete="off"
                  className={cn(inputClass, 'min-w-0 touch:h-11 touch:text-[16px]')}
                  data-testid={`contact-${key}-${i}`}
                />
              )}
              <IconButton
                type="button"
                aria-label={t('removeRow')}
                onClick={() => set(rows.filter((_, n) => n !== i))}
                className="mt-1 touch:mt-0"
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
        {rows.length < 20 && (
          <button
            type="button"
            onClick={() => set([...rows, { label: rows.length ? 'other' : FIRST[key], value: '' }])}
            className="-ml-1 mt-1 flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] text-fg-muted hover:bg-hover touch:h-10"
            data-testid={`contact-add-${key}`}
          >
            <Plus className="size-3.5" />
            {t(`addRow.${key}`)}
          </button>
        )}
      </div>
    );
  };

  const free = known.filter((g) => !groups.includes(g)).slice(0, 8);
  const preview = { name: name || '?', color, icon };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(contact ? 'edit' : 'new')}
        className="top-[6vh] max-h-[88dvh] max-w-[540px] overflow-y-auto"
        data-testid="contact-dialog"
      >
        <form
          method="post"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex items-center gap-4">
            <IconPicker workspaceId={ws} hasIcon={!!icon} onSelect={setIcon}>
              <button
                type="button"
                aria-label={t('picture')}
                title={t('picture')}
                className="group relative shrink-0 rounded-full"
                data-testid="contact-icon"
              >
                <ContactAvatar contact={preview} size={64} />
                <span className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full border border-border bg-bg-elevated text-fg-muted group-hover:text-fg">
                  <SmilePlus className="size-3.5" />
                </span>
              </button>
            </IconPicker>
            <div className="min-w-0 flex-1">
              <Field
                label={t('name')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={200}
                required
                autoComplete="off"
                autoFocus={!isTouchDevice()}
                className="touch:h-11 touch:text-[16px]"
                data-testid="contact-name"
              />
              <div
                className="mt-2 flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-label={t('color')}
              >
                {CONTACT_COLORS.map((c) => {
                  const on = contactColor(preview) === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={t(`colors.${c}`)}
                      onClick={() => setColor(c)}
                      className={cn(
                        'size-5 rounded-full transition-transform hover:scale-110 touch:size-7',
                        on && 'shadow-[0_0_0_2px_var(--bg-elevated),0_0_0_4px_var(--fg-subtle)]',
                      )}
                      style={{ background: `var(--c-${c})` }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <fieldset>
            <legend className={labelClass}>{t('birthday')}</legend>
            <div className="flex gap-1.5">
              <input
                inputMode="numeric"
                value={day}
                onChange={(e) => setDay(e.target.value.replace(/\D/g, '').slice(0, 2))}
                placeholder={t('day')}
                aria-label={t('day')}
                className={cn(inputClass, 'w-16 touch:h-11 touch:text-[16px]')}
                data-testid="contact-day"
              />
              <Select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                aria-label={t('month')}
                className={cn(inputClass, 'min-w-0 flex-1 touch:h-11')}
                data-testid="contact-month"
              >
                <option value="">{t('month')}</option>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={String(i + 1).padStart(2, '0')}>
                    {new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
                      Date.UTC(2000, i, 1),
                    )}
                  </option>
                ))}
              </Select>
              <input
                inputMode="numeric"
                value={year}
                onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={t('yearOptional')}
                aria-label={t('yearOptional')}
                className={cn(inputClass, 'w-[132px] touch:h-11 touch:text-[16px]')}
                data-testid="contact-year"
              />
            </div>
            {!dateOk && day && month && (
              <p className="mt-1 text-[12px] text-[var(--c-red)]" role="alert">
                {t('badDate')}
              </p>
            )}
          </fieldset>

          {list('phones')}
          {list('emails')}
          {list('addresses')}

          <div>
            <span className={labelClass}>{t('groups')}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {groups.map((g) => (
                <span
                  key={g}
                  className="flex h-7 items-center gap-1 rounded-full bg-active pl-3 pr-1 text-[13px]"
                >
                  {g}
                  <button
                    type="button"
                    aria-label={t('removeGroup', { group: g })}
                    onClick={() => setGroups(groups.filter((x) => x !== g))}
                    className="jt-hit flex size-5 items-center justify-center rounded-full hover:bg-hover"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.key !== 'Enter' && e.key !== ',') || !group.trim()) return;
                  e.preventDefault();
                  addGroup(group);
                }}
                maxLength={40}
                placeholder={t('groupPlaceholder')}
                aria-label={t('groups')}
                className={cn(inputClass, 'h-7 w-[190px] touch:h-10 touch:text-[16px]')}
                data-testid="contact-group"
              />
            </div>
            {free.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {free.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => addGroup(g)}
                    className="h-6 rounded-full border border-dashed border-border px-2.5 text-[12px] text-fg-muted hover:bg-hover touch:h-9"
                  >
                    + {g}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Field
            label={t('nickname')}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={100}
            autoComplete="off"
            className="touch:h-11 touch:text-[16px]"
            data-testid="contact-nickname"
          />

          <div className="sticky -bottom-5 -mx-5 -mb-5 flex justify-end gap-2 border-t border-border bg-bg-elevated px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg px-3 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={!name.trim() || !dateOk || busy}
              aria-busy={busy}
              className={primaryButton}
              data-testid="contact-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
