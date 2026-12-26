'use client';

import {
  currentAge,
  daysToTouch,
  nextBirthday,
  type ContactDto,
  type ContactEntry,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ArrowLeft,
  Check,
  Download,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mailHref, smsHref, telHref } from '@/lib/contacts';
import { useSchoolFormat } from '../../school/use-school';
import { DateField } from '../../ui/date-picker';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { Select } from '../../ui/select';
import { ContactAvatar } from './contact-avatar';
import { PageLink } from './page-link';
import type { ContactActions } from './use-contacts';

const WEEKS = [1, 2, 4, 6, 8, 12, 26, 52];

/** Alles zu einer Person; Notiz, Geschenkideen und Erinnerung ändern sich direkt hier */
export function ContactDetail({
  ws,
  contact: c,
  today,
  actions,
  onEdit,
  onDelete,
  onTalked,
  onGroup,
  onBack,
}: {
  ws: string;
  contact: ContactDto;
  today: string;
  actions: ContactActions;
  onEdit: () => void;
  onDelete: () => void;
  onTalked: () => void;
  onGroup: (group: string) => void;
  onBack: () => void;
}) {
  const t = useTranslations('contacts');
  const fmt = useSchoolFormat();
  const { mutate } = actions.update;
  const phone = (c.phones.find((p) => p.label === 'mobile') ?? c.phones[0])?.value;
  const email = c.emails[0]?.value;
  const next = c.birthday ? nextBirthday(c.birthday, today) : null;
  const age = c.birthday ? currentAge(c.birthday, today) : null;
  const wait = daysToTouch(c, today);
  const weeks = [...new Set([...WEEKS, ...(c.remindWeeks ? [c.remindWeeks] : [])])].sort(
    (a, b) => a - b,
  );
  const act =
    'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[color-mix(in_srgb,var(--app)_13%,transparent)] px-4 text-[14px] font-medium transition-colors hover:bg-[color-mix(in_srgb,var(--app)_23%,transparent)] sm:flex-none touch:h-11 [&_svg]:size-4';

  return (
    <article className="mx-auto w-full max-w-[720px] px-4 pb-20 pt-2 sm:px-8" data-testid="contact">
      <div className="flex h-10 items-center gap-1">
        <button
          type="button"
          onClick={onBack}
          className="-ml-2 flex h-8 items-center gap-1.5 rounded-lg px-2 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
          data-testid="contact-back"
        >
          <ArrowLeft className="size-4" />
          {t('overview')}
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="ml-auto flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[14px] text-fg-muted hover:bg-hover hover:text-fg touch:h-11"
          data-testid="contact-edit"
        >
          <Pencil className="size-3.5" />
          {t('editShort')}
        </button>
        <Menu>
          <MenuTrigger asChild>
            <IconButton className="size-8" aria-label={t('more')} data-testid="contact-menu">
              <MoreHorizontal />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem
              icon={Download}
              onSelect={() =>
                window.location.assign(`/api/workspaces/${ws}/contacts/export?contact=${c.id}`)
              }
            >
              {t('exportOne')}
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={Trash2} destructive onSelect={onDelete} data-testid="contact-delete">
              {t('delete')}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <header className="mt-3 flex flex-col items-center text-center">
        <ContactAvatar contact={c} size={96} className="shadow-popover" />
        <h2
          className="mt-4 max-w-full text-balance break-words text-[26px] font-bold leading-tight tracking-tight"
          data-testid="contact-title"
        >
          {c.name}
        </h2>
        {c.nickname && <p className="mt-0.5 text-[15px] text-fg-muted">„{c.nickname}“</p>}
        {c.groups.length > 0 && (
          <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
            {c.groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onGroup(g)}
                className="h-6 rounded-full bg-active px-2.5 text-[12px] text-fg-muted hover:text-fg touch:h-9 touch:px-3.5"
              >
                {g}
              </button>
            ))}
          </div>
        )}
        {(phone || email) && (
          <div className="mt-5 flex w-full justify-center gap-2">
            {phone && (
              <a href={telHref(phone)} className={act} data-testid="contact-call">
                <Phone />
                {t('call')}
              </a>
            )}
            {phone && (
              <a href={smsHref(phone)} className={act}>
                <MessageCircle />
                {t('message')}
              </a>
            )}
            {email && (
              <a href={mailHref(email)} className={act} data-testid="contact-mail">
                <Mail />
                {t('mail')}
              </a>
            )}
          </div>
        )}
      </header>

      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        {next && (
          <Card label={t('birthday')} testId="contact-birthday">
            <p className="text-[17px] font-semibold">
              {c.birthday!.startsWith('-')
                ? fmt.day(`2000${c.birthday!.slice(1)}`, { day: 'numeric', month: 'long' })
                : fmt.day(c.birthday!, { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
            <p className="mt-0.5 text-[13px] text-fg-muted">
              {next.days === 0
                ? next.age === null
                  ? t('todayParty')
                  : t('nowAge', { age: next.age })
                : [
                    age !== null && t('ageNow', { age }),
                    next.age === null
                      ? t('in', { days: next.days })
                      : t('ageIn', { age: next.age, in: t('in', { days: next.days }) }),
                  ]
                    .filter(Boolean)
                    .join(', ')}
            </p>
          </Card>
        )}
        <Card label={t('lastContact')} wide={!next}>
          <div className="flex items-center gap-2">
            <DateField
              value={c.lastContact ?? ''}
              onChange={(day) => mutate({ id: c.id, lastContact: day || null })}
              placeholder={t('never')}
              aria-label={t('lastContact')}
              className="min-w-0 flex-1 touch:h-10"
              data-testid="contact-last"
            />
            <button
              type="button"
              onClick={onTalked}
              disabled={c.lastContact === today}
              className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[color-mix(in_srgb,var(--app)_14%,transparent)] px-2.5 text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--app)_24%,transparent)] disabled:opacity-50 touch:h-10"
              data-testid="contact-talked"
            >
              <Check className="size-3.5" />
              {t('today')}
            </button>
          </div>
          <Select
            value={String(c.remindWeeks ?? '')}
            onChange={(e) => mutate({ id: c.id, remindWeeks: Number(e.target.value) || null })}
            aria-label={t('remind')}
            className="mt-2 h-8 w-full rounded-lg px-1 text-[13px] text-fg-muted hover:bg-hover touch:h-10"
            data-testid="contact-remind"
          >
            <option value="">{t('noReminder')}</option>
            {weeks.map((n) => (
              <option key={n} value={n}>
                {t('everyWeeks', { weeks: n })}
              </option>
            ))}
          </Select>
          {wait !== null && (
            <p
              className={cn(
                'px-1 text-[12px] text-fg-subtle',
                wait <= 0 && 'font-medium text-[var(--app)]',
              )}
              data-testid="contact-wait"
            >
              {wait <= 0 ? t('dueNow') : t('dueIn', { in: t('in', { days: wait }) })}
            </p>
          )}
        </Card>

        {c.phones.length + c.emails.length + c.addresses.length > 0 && (
          <Card label={t('reach')} wide>
            <dl className="-my-1">
              {c.phones.map((e) => (
                <Entry key={`t${e.value}`} entry={e} href={telHref(e.value)} />
              ))}
              {c.emails.map((e) => (
                <Entry key={`m${e.value}`} entry={e} href={mailHref(e.value)} />
              ))}
              {c.addresses.map((e) => (
                <Entry key={`a${e.value}`} entry={e} />
              ))}
            </dl>
          </Card>
        )}

        <Card label={t('gifts')} wide>
          <Gifts contact={c} actions={actions} />
        </Card>
        <Card label={t('note')} wide>
          <Note contact={c} actions={actions} />
        </Card>
        <Card label={t('page')} wide>
          <PageLink ws={ws} contact={c} actions={actions} />
        </Card>
      </div>
    </article>
  );
}

function Card({
  label,
  wide,
  testId,
  children,
}: {
  label: string;
  wide?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        'min-w-0 rounded-2xl border border-border bg-bg-elevated px-4 py-3.5',
        wide && 'sm:col-span-2',
      )}
      data-testid={testId}
    >
      <h3 className="mb-1.5 text-[12px] font-medium text-fg-subtle">{label}</h3>
      {children}
    </section>
  );
}

function Entry({ entry: e, href }: { entry: ContactEntry; href?: string }) {
  const t = useTranslations('contacts');
  return (
    <div className="flex min-h-9 items-baseline gap-3 py-1.5 touch:min-h-11 touch:py-2.5">
      <dt className="w-[72px] shrink-0 text-[13px] text-fg-subtle">{t(`labels.${e.label}`)}</dt>
      <dd className="min-w-0 flex-1 whitespace-pre-line break-words text-[15px]">
        {href ? (
          <a href={href} className="text-accent hover:underline">
            {e.value}
          </a>
        ) : (
          e.value
        )}
      </dd>
    </div>
  );
}

function Gifts({ contact: c, actions }: { contact: ContactDto; actions: ContactActions }) {
  const t = useTranslations('contacts');
  const [text, setText] = useState('');
  const save = (gifts: ContactDto['gifts']) => actions.update.mutate({ id: c.id, gifts });
  const add = () => {
    const value = text.trim();
    if (!value) return;
    const id = Math.random().toString(36).slice(2, 12);
    save([...c.gifts, { id, text: value, done: false }]);
    setText('');
  };
  return (
    <>
      <ul>
        {c.gifts.map((g) => (
          <li
            key={g.id}
            className="group -mx-2 flex min-h-9 items-center gap-2.5 rounded-lg px-2 hover:bg-hover touch:min-h-11"
            data-testid="contact-gift"
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={g.done}
              aria-label={g.text}
              onClick={() =>
                save(c.gifts.map((x) => (x.id === g.id ? { ...x, done: !x.done } : x)))
              }
              className={cn(
                'jt-hit flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--app)] transition-all active:scale-90',
                g.done && 'bg-[var(--app)]',
              )}
            >
              <Check
                className={cn('size-3 text-white transition-transform', !g.done && 'scale-0')}
                strokeWidth={3.5}
              />
            </button>
            <span
              className={cn(
                'min-w-0 flex-1 break-words py-1 text-[15px]',
                g.done && 'text-fg-subtle line-through',
              )}
            >
              {g.text}
            </span>
            <IconButton
              aria-label={t('removeGift')}
              onClick={() => save(c.gifts.filter((x) => x.id !== g.id))}
              className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100"
            >
              <X />
            </IconButton>
          </li>
        ))}
      </ul>
      {c.gifts.length < 100 && (
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex items-center gap-2.5"
        >
          <Plus className="size-[18px] shrink-0 text-fg-subtle" aria-hidden />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={add}
            maxLength={300}
            placeholder={t('giftPlaceholder')}
            aria-label={t('giftPlaceholder')}
            autoComplete="off"
            className="h-9 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-subtle touch:h-11 touch:text-[16px]"
            data-testid="contact-gift-input"
          />
        </form>
      )}
    </>
  );
}

/** Notiz speichert sich kurz nach dem Tippen von selbst */
function Note({ contact: c, actions }: { contact: ContactDto; actions: ContactActions }) {
  const t = useTranslations('contacts');
  const [text, setText] = useState(c.note);
  const { mutate } = actions.update;
  const pending = useRef<string | null>(null);
  const flush = useRef(() => {});
  flush.current = () => {
    if (pending.current === null) return;
    mutate({ id: c.id, note: pending.current });
    pending.current = null;
  };
  useEffect(() => {
    if (pending.current === null) return;
    const timer = setTimeout(() => flush.current(), 800);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => () => flush.current(), []);
  return (
    <textarea
      value={text}
      onChange={(e) => {
        pending.current = e.target.value;
        setText(e.target.value);
      }}
      onBlur={() => flush.current()}
      rows={3}
      maxLength={10_000}
      placeholder={t('notePlaceholder')}
      aria-label={t('note')}
      className={cn(
        inputClass,
        '-mx-1 h-auto max-h-[360px] min-h-[72px] resize-none border-transparent bg-transparent px-1 py-1 text-[15px] leading-relaxed shadow-none [field-sizing:content] hover:border-transparent focus:border-transparent focus:shadow-none touch:text-[16px]',
      )}
      data-testid="contact-note"
    />
  );
}
