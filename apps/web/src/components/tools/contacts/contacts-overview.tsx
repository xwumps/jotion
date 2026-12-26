'use client';

import type { ContactDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Cake, Check, Gift, HandHeart, Mail, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { mailHref, telHref, touchList, upcomingBirthdays } from '@/lib/contacts';
import { useSchoolFormat } from '../../school/use-school';
import { Confetti } from '../../ui/confetti';
import { ContactAvatar } from './contact-avatar';

const circle =
  'flex size-8 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-active hover:text-fg touch:size-11 [&_svg]:size-4';

/** Einstieg der App: wer als Nächstes Geburtstag hat und bei wem man sich melden wollte */
export function ContactsOverview({
  contacts,
  today,
  compact,
  onOpen,
  onTalked,
}: {
  contacts: ContactDto[];
  today: string;
  /** Über der Liste (Handy): nur das Wichtigste */
  compact?: boolean;
  onOpen: (id: string) => void;
  onTalked: (c: ContactDto) => void;
}) {
  const t = useTranslations('contacts');
  const fmt = useSchoolFormat();
  const all = upcomingBirthdays(contacts, today);
  const [first, ...others] = all;
  const rest = others.slice(0, compact ? 2 : 6);
  const touch = touchList(contacts, today);
  const due = touch.filter((c) => c.days <= 0).slice(0, compact ? 3 : 8);
  const next = touch.find((c) => c.days > 0);
  const heading = 'flex items-center gap-2 text-[13px] font-medium text-fg-muted [&_svg]:size-4';

  return (
    <div
      className={cn('flex flex-col', compact ? 'gap-4' : 'gap-8')}
      data-testid="contacts-overview"
    >
      {(first || !compact) && (
        <section data-testid="contacts-birthdays">
          <h2 className={heading}>
            <Cake className="text-[var(--app)]" aria-hidden />
            {t('nextBirthdays')}
          </h2>
          {first ? (
            <>
              <button
                type="button"
                onClick={() => onOpen(first.contact.id)}
                className={cn(
                  'jt-app-card mt-2 flex w-full items-center text-left',
                  compact ? 'gap-3.5 p-3.5' : 'gap-5 p-6',
                )}
                data-testid="contacts-next"
              >
                <ContactAvatar
                  contact={first.contact}
                  size={compact ? 52 : 80}
                  className="shadow-[0_0_0_4px_color-mix(in_srgb,var(--app)_18%,transparent)]"
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block font-bold tracking-tight',
                      compact ? 'text-[17px]' : 'text-[22px] leading-tight',
                    )}
                  >
                    {first.next.days === 0
                      ? t('birthdayToday', { name: first.contact.name })
                      : t('turns', { name: first.contact.name, age: first.next.age ?? 0 })}
                  </span>
                  <span className="mt-0.5 block text-[14px] text-fg-muted">
                    {first.next.days === 0
                      ? first.next.age !== null && t('nowAge', { age: first.next.age })
                      : `${t('in', { days: first.next.days })}, ${fmt.day(first.next.day, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                  </span>
                  <Gifts contact={first.contact} />
                </span>
              </button>
              {first.next.days === 0 && !compact && <Confetti count={50} />}
              {rest.length > 0 && (
                <ul
                  className={cn('mt-2 grid gap-x-3', !compact && 'xl:grid-cols-2')}
                  data-testid="contacts-upcoming"
                >
                  {rest.map(({ contact: c, next: n }) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onOpen(c.id)}
                        className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-hover"
                      >
                        <DateLeaf day={n.day} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium">{c.name}</span>
                          <span className="block text-[13px] text-fg-muted">
                            {n.age === null
                              ? t('in', { days: n.days })
                              : t('ageIn', { age: n.age, in: t('in', { days: n.days }) })}
                          </span>
                        </span>
                        <Gifts contact={c} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="mt-2 text-[14px] text-fg-subtle">{t('noBirthdays')}</p>
          )}
        </section>
      )}

      {(due.length > 0 || !compact) && (
        <section data-testid="contacts-touch">
          <h2 className={heading}>
            <HandHeart className="text-[var(--app)]" aria-hidden />
            {t('keepInTouch')}
          </h2>
          {due.length > 0 ? (
            <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-bg-elevated [&>*+*]:border-t [&>*+*]:border-border">
              {due.map(({ contact: c }) => (
                <li key={c.id} className="flex min-h-14 items-center gap-1 pr-2">
                  <button
                    type="button"
                    onClick={() => onOpen(c.id)}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3 text-left hover:bg-hover"
                    data-testid="contacts-touch-item"
                    data-name={c.name}
                  >
                    <ContactAvatar contact={c} size={34} />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">{c.name}</span>
                      <span className="block truncate text-[13px] text-fg-muted">
                        {c.lastContact
                          ? t('lastOn', {
                              day: fmt.day(c.lastContact, {
                                day: 'numeric',
                                month: compact ? 'short' : 'long',
                                ...(c.lastContact.slice(0, 4) !== today.slice(0, 4) && {
                                  year: 'numeric',
                                }),
                              }),
                            })
                          : t('neverTalked')}
                      </span>
                    </span>
                  </button>
                  {c.phones[0] && (
                    <a
                      href={telHref(c.phones[0].value)}
                      className={circle}
                      aria-label={t('callName', { name: c.name })}
                    >
                      <Phone />
                    </a>
                  )}
                  {!c.phones[0] && c.emails[0] && (
                    <a
                      href={mailHref(c.emails[0].value)}
                      className={circle}
                      aria-label={t('mailName', { name: c.name })}
                    >
                      <Mail />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onTalked(c)}
                    title={t('talked')}
                    className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--app)_14%,transparent)] px-3 text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--app)_24%,transparent)] touch:h-10"
                    data-testid="contacts-talked"
                  >
                    <Check className="size-3.5" />
                    <span className={cn(compact && 'sr-only')}>{t('talked')}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[14px] text-fg-subtle">
              {next
                ? t('allInTouch', { name: next.contact.name, in: t('in', { days: next.days }) })
                : t('noReminders')}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

/** Kalenderblatt mit Monat und Tag */
function DateLeaf({ day }: { day: string }) {
  const fmt = useSchoolFormat();
  return (
    <span className="flex w-10 shrink-0 flex-col items-center overflow-hidden rounded-lg border border-border bg-bg-elevated leading-none">
      <span className="w-full bg-[color-mix(in_srgb,var(--app)_18%,transparent)] py-[3px] text-center text-[10px] font-semibold uppercase">
        {fmt.day(day, { month: 'short' }).replace('.', '').slice(0, 3)}
      </span>
      <span className="py-1 text-[16px] font-semibold tabular-nums">{Number(day.slice(8))}</span>
    </span>
  );
}

function Gifts({ contact }: { contact: ContactDto }) {
  const t = useTranslations('contacts');
  const open = contact.gifts.filter((g) => !g.done).length;
  if (!open) return null;
  return (
    <span className="mt-1 flex shrink-0 items-center gap-1 text-[12px] font-medium text-[var(--app)]">
      <Gift className="size-3.5" aria-hidden />
      {t('giftCount', { count: open })}
    </span>
  );
}
