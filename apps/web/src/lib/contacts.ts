import {
  CONTACT_COLORS,
  daysToTouch,
  nextBirthday,
  type BirthdayDate,
  type ContactColor,
  type ContactDto,
} from '@jotion/shared';
import { toolHref } from './tools';

export const contactHref = (ws: string, id: string) => `${toolHref(ws, 'contacts')}?contact=${id}`;

/** Höchstens zwei Anfangsbuchstaben: erster und letzter Name */
export function initials(name: string): string {
  const words = name.split(/[\s-]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const first = (w: string | undefined) => (w ? (/[\p{L}\p{N}]/u.exec(w)?.[0] ?? '') : '');
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')).toUpperCase();
}

/** Eigene Farbe, sonst eine feste je Name */
export function contactColor(c: Pick<ContactDto, 'name' | 'color'>): ContactColor {
  if (c.color) return c.color;
  // FNV-1a, die oberen Bits mischen am besten
  let hash = 0x811c9dc5;
  for (const ch of c.name) hash = Math.imul(hash ^ ch.codePointAt(0)!, 0x01000193);
  return CONTACT_COLORS[((hash ^ (hash >>> 15)) >>> 8) % CONTACT_COLORS.length]!;
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Buchstabe in der Leiste; Umlaute stehen beim Grundbuchstaben, alles andere unter # */
export function letterOf(name: string): string {
  const ch = plain(name.trim()).charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}

/** Sortiert und nach Buchstaben gruppiert, # am Ende */
export function byLetter(contacts: ContactDto[], locale: string): [string, ContactDto[]][] {
  const order = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const groups = new Map<string, ContactDto[]>();
  for (const c of [...contacts].sort((a, b) => order.compare(a.name, b.name))) {
    const letter = letterOf(c.name);
    groups.set(letter, [...(groups.get(letter) ?? []), c]);
  }
  return [...groups].sort(([a], [b]) => Number(a === '#') - Number(b === '#') || (a < b ? -1 : 1));
}

/** Jedes Wort muss vorkommen, in Namen, Gruppen, Nummern, Adressen oder Notiz */
export function filterContacts(
  contacts: ContactDto[],
  text: string,
  group: string | null,
): ContactDto[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return contacts.filter((c) => {
    if (group && !c.groups.includes(group)) return false;
    if (!words.length) return true;
    const values = [...c.phones, ...c.emails, ...c.addresses].map((e) => e.value);
    const hay = plain([c.name, c.nickname ?? '', ...c.groups, ...values, c.note].join(' '));
    const numbers = c.phones.map((p) => p.value.replace(/\D/g, '')).join(' ');
    return words.every((w) => hay.includes(w) || (/^\d{3,}$/.test(w) && numbers.includes(w)));
  });
}

export const contactGroups = (contacts: ContactDto[]): string[] =>
  [...new Set(contacts.flatMap((c) => c.groups))].sort((a, b) => a.localeCompare(b));

/** Kommende Geburtstage, der nächste zuerst */
export const upcomingBirthdays = <T extends { name: string; birthday: string | null }>(
  contacts: T[],
  today: string,
): { contact: T; next: BirthdayDate & { days: number } }[] =>
  contacts
    .flatMap((contact) =>
      contact.birthday ? [{ contact, next: nextBirthday(contact.birthday, today) }] : [],
    )
    .sort((a, b) => a.next.days - b.next.days || a.contact.name.localeCompare(b.contact.name));

/** Kontakte mit Erinnerung, am längsten überfällig zuerst; `days` ist negativ, wenn überfällig */
export const touchList = (contacts: ContactDto[], today: string) =>
  contacts
    .flatMap((contact) => {
      const days = daysToTouch(contact, today);
      return days === null ? [] : [{ contact, days }];
    })
    .sort((a, b) => a.days - b.days || a.contact.name.localeCompare(b.contact.name));

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+*#]/g, '')}`;
export const smsHref = (phone: string) => `sms:${phone.replace(/[^\d+*#]/g, '')}`;
export const mailHref = (email: string) =>
  `mailto:${encodeURIComponent(email).replace('%40', '@')}`;
