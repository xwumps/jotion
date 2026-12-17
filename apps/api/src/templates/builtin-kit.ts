import type { PmNode } from '@jotion/editor/projection';
import type {
  CreatablePropertyType,
  FilterOperator,
  OptionColor,
  RelativeDate,
  RollupAggregation,
  StatusGroup,
  TemplateCategory,
} from '@jotion/shared';

/**
 * Bausteine für mitgelieferte Vorlagen: Typen der Baupläne und kleine Helfer für Inhalt,
 * Optionen und Beispielzeilen. Alle Texte gibt es auf Deutsch und Englisch.
 */

export type Lang = 'de' | 'en';
export type T = { de: string; en: string };

export interface PropBlueprint {
  ref: string;
  name: T;
  type: CreatablePropertyType;
  options?: { name: T; color: OptionColor; group?: StatusGroup }[];
  config?: Record<string, unknown>;
  /** Formel je Sprache (Spaltennamen unterscheiden sich) */
  formula?: T;
  /** Relation auf eine andere Datenbank des Bauplans, optional mit Gegenspalte */
  relation?: { db: string; reverse?: { ref: string; name: T } };
  /** Rollup über eine Relation (auch eine Gegenspalte) auf eine Spalte der Zieldatenbank */
  rollup?: { relation: string; target: string; aggregation: RollupAggregation };
}
export interface ViewBlueprint {
  name: T;
  type: 'table' | 'board' | 'list' | 'gallery' | 'feed' | 'calendar' | 'timeline';
  groupBy?: string;
  date?: string;
  sorts?: { ref: string; direction: 'asc' | 'desc' }[];
  /** Filter (alle Bedingungen müssen gelten); Auswahlwerte als deutscher Optionsname */
  filter?: ViewFilterBlueprint[];
}
export interface ViewFilterBlueprint {
  ref: string;
  operator: FilterOperator;
  value?: string | number | boolean | { option: string } | { relative: RelativeDate };
}
/**
 * Werte: Optionsname (T oder deutscher Name), Datum als { days } relativ zu heute, Wahrheitswert,
 * Zahl, Text (T) und Relationen als { rows } mit Zeilen-Refs der Zieldatenbank
 */
export type RowValue =
  T | string | number | boolean | { days: number; endDays?: number } | { rows: string[] } | null;
export interface RowBlueprint {
  /** Für Relationen: Verweis aus anderen Zeilen */
  ref?: string;
  title: T;
  values?: Record<string, RowValue>;
}
export interface DbBlueprint {
  ref: string;
  title: T;
  /** Name der Titel-Spalte */
  titleName?: T;
  properties: PropBlueprint[];
  views: ViewBlueprint[];
  rows: RowBlueprint[];
}
export interface PageBlueprint {
  title: T;
  icon: string;
  content: (lang: Lang) => PmNode[];
}
export interface Blueprint {
  key: string;
  icon: string;
  title: T;
  description: T;
  category: Exclude<TemplateCategory, 'custom'>;
  databases: DbBlueprint[];
  /** Unterseiten (erscheinen als Unterseiten-Blöcke am Ende) */
  pages?: PageBlueprint[];
  content: (lang: Lang) => PmNode[];
}

export const t = (de: string, en: string): T => ({ de, en });
/** Text je Sprache */
export const L = (l: Lang, de: string, en: string) => (l === 'de' ? de : en);

export const text = (s: string, marks?: string[]): PmNode => ({
  type: 'text',
  text: s,
  ...(marks?.length ? { marks: marks.map((m) => ({ type: m })) } : {}),
});
export const h = (level: 1 | 2 | 3, s: string): PmNode => ({
  type: 'heading',
  attrs: { level },
  content: [text(s)],
});
export const p = (...parts: (string | PmNode)[]): PmNode => ({
  type: 'paragraph',
  content: parts.filter((x) => x !== '').map((x) => (typeof x === 'string' ? text(x) : x)),
});
/** Absatz mit fettem Anfang: "Label: Text" */
export const lp = (label: string, rest: string): PmNode => p(text(label, ['bold']), ` ${rest}`);
export const callout = (icon: string, s: string): PmNode => ({
  type: 'callout',
  attrs: { icon },
  content: [p(s)],
});
export const todos = (items: string[]): PmNode => ({
  type: 'taskList',
  content: items.map((s) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(s)] })),
});
export const bullets = (items: string[]): PmNode => ({
  type: 'bulletList',
  content: items.map((s) => ({ type: 'listItem', content: [p(s)] })),
});
export const numbered = (items: string[]): PmNode => ({
  type: 'orderedList',
  content: items.map((s) => ({ type: 'listItem', content: [p(s)] })),
});
export const quote = (s: string): PmNode => ({ type: 'blockquote', content: [p(s)] });
export const hr = (): PmNode => ({ type: 'horizontalRule' });
export const toc = (): PmNode => ({ type: 'tableOfContents' });
/** Platzhalter für eine Datenbank des Bauplans (wird beim Anlegen durch die ID ersetzt) */
export const dbBlock = (ref: string): PmNode => ({
  type: 'database',
  attrs: { databaseId: `db:${ref}` },
});
export const meta = (lang: Lang) =>
  p(
    text(lang === 'de' ? 'Angelegt am @heute von @ersteller' : 'Created on @today by @creator', [
      'italic',
    ]),
  );

/** Option einer Auswahl- oder Status-Spalte */
export const o = (de: string, en: string, color: OptionColor, group?: StatusGroup) => ({
  name: t(de, en),
  color,
  ...(group ? { group } : {}),
});
/** Beispielzeile */
export const row = (
  de: string,
  en: string,
  values?: Record<string, RowValue>,
  ref?: string,
): RowBlueprint => ({ title: t(de, en), ...(values ? { values } : {}), ...(ref ? { ref } : {}) });
/** Datum relativ zu heute (optional mit Ende) */
export const d = (days: number, endDays?: number) =>
  endDays === undefined ? { days } : { days, endDays };
/** Verknüpfte Zeilen */
export const rel = (...rows: string[]) => ({ rows });

/** Zahl als Euro-Betrag */
export const EURO = { format: 'euro', precision: 2 };
/** Zahl als Fortschrittsring (0 bis 100) */
export const RING = { display: 'ring', divideBy: 100, displayColor: 'green' };
/** Zahl als Fortschrittsbalken (0 bis 100) */
export const BAR = { display: 'bar', divideBy: 100, displayColor: 'blue' };

export const STATUS = [
  o('Offen', 'To do', 'gray', 'todo'),
  o('In Arbeit', 'In progress', 'blue', 'in_progress'),
  o('Erledigt', 'Done', 'green', 'complete'),
];
export const PRIORITY = [
  o('Hoch', 'High', 'red'),
  o('Mittel', 'Medium', 'yellow'),
  o('Niedrig', 'Low', 'gray'),
];
export const SUBJECTS = [
  o('Mathe', 'Maths', 'blue'),
  o('Deutsch', 'German', 'red'),
  o('Englisch', 'English', 'purple'),
  o('Bio', 'Biology', 'green'),
  o('Sport', 'PE', 'orange'),
];
export const DAYS = [
  t('Montag', 'Monday'),
  t('Dienstag', 'Tuesday'),
  t('Mittwoch', 'Wednesday'),
  t('Donnerstag', 'Thursday'),
  t('Freitag', 'Friday'),
];
export const WEEK = [...DAYS, t('Samstag', 'Saturday'), t('Sonntag', 'Sunday')];
