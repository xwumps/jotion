/** Kontakte: persönliches Adressbuch eines Nutzers mit Geburtstagen, Geschenkideen und Erinnerungen. */
import { z } from 'zod';
import { pageIconSchema, type PageIcon } from './contracts';

export const MAX_CONTACTS = 2000;
/** Zeichen einer vCard-Datei ohne Bilder (siehe `readVcard`) */
export const MAX_VCARD_CHARS = 2_000_000;

export const CONTACT_LABELS = ['mobile', 'home', 'work', 'other'] as const;
export type ContactLabel = (typeof CONTACT_LABELS)[number];
export const CONTACT_COLORS = [
  'pink',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'brown',
] as const;
export type ContactColor = (typeof CONTACT_COLORS)[number];

const DAY_MS = 86_400_000;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const plusDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** "JJJJ-MM-TT", ohne Jahr "--MM-TT" (Schreibweise aus vCard 4.0) */
export function isBirthday(value: string): boolean {
  const m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [month, day] = [Number(m[2]), Number(m[3])];
  if (m[1] !== '-' && Number(m[1]) < 1800) return false;
  // Ohne Jahr gilt ein Schaltjahr, damit der 29. Februar geht
  const year = m[1] === '-' ? 2000 : Number(m[1]);
  return (
    month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
  );
}

export const birthYear = (birthday: string): number | null =>
  birthday.startsWith('-') ? null : Number(birthday.slice(0, 4));

/** Tag des Geburtstags in einem Jahr; der 29. Februar fällt sonst auf den 28. Null bis zur Geburt */
export function birthdayIn(birthday: string, year: number): string | null {
  const born = birthYear(birthday);
  if (born !== null && year <= born) return null;
  const day = birthday.slice(-5);
  return `${year}-${day === '02-29' && !isLeap(year) ? '02-28' : day}`;
}

export interface BirthdayDate {
  day: string;
  /** Alter, das man an diesem Tag erreicht; null ohne Geburtsjahr */
  age: number | null;
}

/** Alle Geburtstage eines Zeitraums (beide Tage eingeschlossen) */
export function birthdaysBetween(birthday: string, from: string, to: string): BirthdayDate[] {
  const born = birthYear(birthday);
  const out: BirthdayDate[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    const day = birthdayIn(birthday, y);
    if (day && day >= from && day <= to) out.push({ day, age: born === null ? null : y - born });
  }
  return out;
}

/** Der nächste Geburtstag ab heute (heute zählt mit) und die Tage bis dahin */
export function nextBirthday(birthday: string, today: string): BirthdayDate & { days: number } {
  const start = Math.max(Number(today.slice(0, 4)), (birthYear(birthday) ?? 0) + 1);
  const next = [start, start + 1].map((y) => birthdayIn(birthday, y)!).find((d) => d >= today)!;
  const born = birthYear(birthday);
  return {
    day: next,
    age: born === null ? null : Number(next.slice(0, 4)) - born,
    days: daysFrom(today, next),
  };
}

/** Alter heute in vollen Jahren */
export function currentAge(birthday: string, today: string): number | null {
  const born = birthYear(birthday);
  if (born === null) return null;
  const year = Number(today.slice(0, 4));
  const day = birthdayIn(birthday, year);
  return Math.max(0, year - born - (day !== null && day > today ? 1 : 0));
}

/** Tage bis zum nächsten Melden, negativ wenn überfällig; null ohne Erinnerung */
export function daysToTouch(
  c: Pick<ContactDto, 'remindWeeks' | 'lastContact' | 'addedAt'>,
  today: string,
): number | null {
  if (!c.remindWeeks) return null;
  return daysFrom(today, plusDays(c.lastContact ?? c.addedAt.slice(0, 10), c.remindWeeks * 7));
}

// NUL kann PostgreSQL nicht speichern
const text = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().max(max));
const entries = (max: number) =>
  z
    .array(z.object({ label: z.enum(CONTACT_LABELS), value: text(max) }).strict())
    .max(20)
    .transform((list) => list.filter((e) => e.value));
export type ContactEntry = { label: ContactLabel; value: string };

const fields = {
  name: text(200).pipe(z.string().min(1)),
  nickname: text(100).nullable(),
  phones: entries(100),
  emails: entries(254),
  addresses: entries(500),
  birthday: z.string().refine(isBirthday, 'Ungültiger Geburtstag').nullable(),
  groups: z
    .array(text(40))
    .max(20)
    .transform((list) => {
      const seen = new Map<string, string>();
      for (const g of list) if (g && !seen.has(g.toLowerCase())) seen.set(g.toLowerCase(), g);
      return [...seen.values()];
    }),
  note: z
    .string()
    .max(10_000)
    .transform((v) => v.replaceAll('\0', '')),
  gifts: z
    .array(
      z
        .object({
          id: z.string().min(1).max(40),
          text: text(300).pipe(z.string().min(1)),
          done: z.boolean(),
        })
        .strict(),
    )
    .max(100),
  color: z.enum(CONTACT_COLORS).nullable(),
  icon: pageIconSchema.nullable(),
  pageId: z.uuid().nullable(),
  lastContact: z.iso.date().nullable(),
  /** Alle wie viele Wochen melden */
  remindWeeks: z.number().int().min(1).max(104).nullable(),
};
export const updateContactSchema = z.object(fields).partial().strict();
export const createContactSchema = updateContactSchema.required({ name: true });
export type CreateContactInput = z.input<typeof createContactSchema>;
export type UpdateContactInput = z.input<typeof updateContactSchema>;

export interface GiftIdea {
  id: string;
  text: string;
  done: boolean;
}
export interface ContactDto {
  id: string;
  name: string;
  nickname: string | null;
  phones: ContactEntry[];
  emails: ContactEntry[];
  addresses: ContactEntry[];
  birthday: string | null;
  groups: string[];
  note: string;
  gifts: GiftIdea[];
  /** Ohne eigene Farbe wählt die Oberfläche eine zum Namen */
  color: ContactColor | null;
  icon: PageIcon | null;
  /** Verknüpfte Seite, solange sie sichtbar ist */
  page: { id: string; title: string; icon: PageIcon | null } | null;
  lastContact: string | null;
  remindWeeks: number | null;
  addedAt: string;
}
/** Kurzform für Kalender, "Mein Tag" und die Zahl an der App */
export type ContactBirthdayDto = Pick<ContactDto, 'id' | 'name' | 'color' | 'icon'> & {
  birthday: string;
};

export const importContactsSchema = z
  .object({
    vcf: z.string().min(1).max(MAX_VCARD_CHARS),
    /** Nur zeigen, was in der Datei steht */
    dryRun: z.boolean().default(false),
    /** Nummern der Einträge, die angelegt werden; ohne Angabe alle, die es noch nicht gibt */
    only: z.array(z.number().int().min(0)).max(MAX_CONTACTS).optional(),
  })
  .strict();
export type ImportContactsInput = z.input<typeof importContactsSchema>;
export interface ContactImportEntryDto {
  /** Stelle in der Datei, ab 0 */
  index: number;
  name: string;
  phone: string | null;
  email: string | null;
  birthday: string | null;
  /** Gibt es wohl schon; ohne id steht der Doppelgänger weiter oben in der Datei */
  duplicate: { id: string | null; name: string } | null;
}
export interface ContactImportDto {
  entries: ContactImportEntryDto[];
  created: number;
}
