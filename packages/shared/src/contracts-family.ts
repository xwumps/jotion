/** Familienplaner: Personen, Termine mit Wiederholung, Aufgabenplan mit Sternen, Belohnungen, Pinnwand. */
import { z } from 'zod';
import { CONTACT_COLORS, type ContactColor } from './contracts-contacts';
import { pageIconSchema, type PageIcon } from './contracts';
import { FAMILY_REPEATS, FAMILY_TURNS, type FamilyRepeat, type FamilyTurn } from './family';

export const MAX_FAMILY_PEOPLE = 20;
export const MAX_FAMILY_EVENTS = 5000;
export const MAX_FAMILY_CHORES = 200;
export const MAX_FAMILY_REWARDS = 50;
export const MAX_FAMILY_NOTES = 100;
/** Längster Zeitraum, den der Plan auf einmal lädt */
export const MAX_FAMILY_DAYS = 400;

export const FAMILY_PARTS = ['people', 'events', 'chores', 'rewards', 'notes'] as const;
export type FamilyPart = (typeof FAMILY_PARTS)[number];

const day = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const line = (max: number) => z.string().trim().min(1).max(max);
/** Leerer Text gilt als nicht angegeben */
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((s) => s || null);
const people = z
  .array(z.uuid())
  .max(MAX_FAMILY_PEOPLE)
  .transform((ids) => [...new Set(ids)]);
const weekdays = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .transform((d) => [...new Set(d)].sort((a, b) => a - b));

export const familyRangeSchema = z
  .object({ from: day, to: day })
  .strict()
  .refine((r) => r.from <= r.to, 'Der Zeitraum endet vor dem Anfang')
  .refine(
    (r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 < MAX_FAMILY_DAYS,
    'Der Zeitraum ist zu lang',
  );

export const familyPersonSchema = z
  .object({
    name: line(60),
    color: z.enum(CONTACT_COLORS),
    icon: pageIconSchema.nullable().default(null),
    /** Konto dieser Person, falls sie Jotion selbst benutzt */
    userId: z.uuid().nullable().default(null),
  })
  .strict();

export const familyEventSchema = z
  .object({
    title: line(200),
    /** Leer: alle */
    personIds: people,
    /** Wer bringt, abholt oder begleitet */
    helperId: z.uuid().nullable().default(null),
    day,
    /** Letzter Tag, nur ohne Wiederholung */
    endDay: day.nullable().default(null),
    startTime: time.nullable().default(null),
    endTime: time.nullable().default(null),
    place: optional(200),
    note: optional(2000),
    repeat: z.enum(FAMILY_REPEATS).default('none'),
    /** 1 = Montag; nur bei wöchentlich und alle zwei Wochen, leer: Wochentag des ersten Termins */
    weekdays: weekdays.default([]),
    until: day.nullable().default(null),
  })
  .strict()
  .refine((e) => !e.endDay || e.endDay >= e.day, 'Das Ende liegt vor dem Anfang')
  .refine((e) => !e.until || e.until >= e.day, 'Die Wiederholung endet vor dem ersten Termin')
  .refine((e) => !e.endTime || e.startTime, 'Ein Ende braucht einen Anfang')
  .refine(
    (e) => !e.endTime || (e.endDay && e.endDay > e.day) || e.endTime > e.startTime!,
    'Das Ende liegt vor dem Anfang',
  );

/** Einen Tag aus der Wiederholung nehmen und auf Wunsch durch einen eigenen Termin ersetzen */
export const skipFamilyEventSchema = z
  .object({ day, instead: familyEventSchema.optional() })
  .strict();

export const familyChoreSchema = z
  .object({
    title: line(120),
    icon: pageIconSchema.nullable().default(null),
    /** Leer: wer gerade Zeit hat */
    personIds: people,
    turn: z.enum(FAMILY_TURNS).default('each'),
    /** Leer: einmalig am Starttag */
    weekdays,
    startDay: day,
    stars: z.number().int().min(0).max(20).default(1),
  })
  .strict();

export const checkFamilyChoreSchema = z
  .object({ personId: z.uuid(), day, done: z.boolean() })
  .strict();

export const familyRewardSchema = z
  .object({
    title: line(120),
    icon: pageIconSchema.nullable().default(null),
    cost: z.number().int().min(1).max(1000),
  })
  .strict();
export const redeemFamilyRewardSchema = z.object({ personId: z.uuid() }).strict();

export const familyNoteSchema = z
  .object({
    text: line(1000),
    color: z.enum(CONTACT_COLORS),
    personId: z.uuid().nullable().default(null),
  })
  .strict();

export type FamilyPersonInput = z.input<typeof familyPersonSchema>;
export type FamilyEventInput = z.input<typeof familyEventSchema>;
export type FamilyChoreInput = z.input<typeof familyChoreSchema>;
export type FamilyRewardInput = z.input<typeof familyRewardSchema>;
export type FamilyNoteInput = z.input<typeof familyNoteSchema>;

export interface FamilyPersonDto {
  id: string;
  name: string;
  color: ContactColor;
  icon: PageIcon | null;
  userId: string | null;
  /** Verdiente minus eingelöste Sterne */
  stars: number;
}
export interface FamilyEventDto {
  id: string;
  title: string;
  personIds: string[];
  helperId: string | null;
  day: string;
  endDay: string | null;
  /** Ortszeit HH:MM, ohne Zeitzone */
  startTime: string | null;
  endTime: string | null;
  place: string | null;
  note: string | null;
  repeat: FamilyRepeat;
  weekdays: number[];
  until: string | null;
  /** Ausgefallene Tage einer Wiederholung */
  skipped: string[];
}
export interface FamilyChoreDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  personIds: string[];
  turn: FamilyTurn;
  weekdays: number[];
  startDay: string;
  stars: number;
}
export interface FamilyCheckDto {
  choreId: string;
  personId: string;
  day: string;
}
export interface FamilyRewardDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  cost: number;
}
export interface FamilyRedemptionDto {
  id: string;
  personId: string;
  title: string;
  cost: number;
  at: string;
}
export interface FamilyNoteDto {
  id: string;
  text: string;
  color: ContactColor;
  personId: string | null;
}
export interface FamilyDto {
  people: FamilyPersonDto[];
  /** Alles, was in den Zeitraum fallen kann; die Tage rechnet `eventsOn` aus */
  events: FamilyEventDto[];
  chores: FamilyChoreDto[];
  checks: FamilyCheckDto[];
  rewards: FamilyRewardDto[];
  /** Zuletzt eingelöst, neueste zuerst */
  redeemed: FamilyRedemptionDto[];
  notes: FamilyNoteDto[];
}
