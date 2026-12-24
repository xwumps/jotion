import type { OptionColorValue } from './contracts-database';

/** Bereich Schule: Namen und Angaben aus WebUntis lesbar machen, Farben der Fächer. */

/**
 * Farben der Fächer im Stundenplan, in der Reihenfolge der automatischen Vergabe. Eine Oberstufe
 * hat leicht mehr Fächer als Jotion Farben, deshalb kommen eigene Töne dazu. Rot steht am Ende,
 * weil Entfall rot ist.
 */
export const SUBJECT_COLORS = [
  'blue',
  'green',
  'orange',
  'purple',
  'yellow',
  'pink',
  '#1a9e96',
  'brown',
  '#5560d6',
  '#7c9a16',
  '#a03aa8',
  '#e07a5f',
  '#5b7a99',
  'red',
  'gray',
] as const satisfies readonly OptionColorValue[];
export type SubjectColor = (typeof SUBJECT_COLORS)[number];

/** Kursnummer am Ende eines Fachnamens, z. B. "11.5" oder "11.5 (+12b)" */
const COURSE_SUFFIX = /\s+\d{1,2}[./]\d{1,2}[a-z]?(\s*\([^)]*\))?$/i;

/**
 * Fachname ohne Kursnummer: "Biologie 11.5" → "Biologie", "Sport 11.5 (+12b)" → "Sport".
 * Fehlende Leerzeichen nach Kommas werden ergänzt, damit lange Namen umbrechen können.
 */
export function subjectLabel(name: string): string {
  const s = name.trim();
  return (s.replace(COURSE_SUFFIX, '').trim() || s).replace(/,(?=\S)/g, ', ');
}

/**
 * Kündigt der Text einer Stunde eine Klausur an? Viele Schulen geben Klausuren nicht als solche
 * frei, sondern schreiben sie nur in den Vertretungstext. "Klausuraufsicht" (die Lehrkraft fehlt)
 * zählt nicht.
 */
export function announcesExam(text: string): boolean {
  return /(^|[^\p{L}])(klausur|klassenarbeit|kursarbeit|schulaufgabe|prüfung|exam)($|[^\p{L}])/iu.test(
    text,
  );
}

/** Mittagessen und Pausen stehen bei manchen Schulen als Fach im Plan */
export function isBreakLesson(title: string): boolean {
  return /^(mittag|pause\b|mensa|lunch|break\b)/i.test(title.trim());
}

/** Ferien ohne eigenen Namen: Untis liefert dann nur den Zeitraum, z. B. "21.12.2026-31.12.2026" */
export function isDateOnlyTitle(title: string): boolean {
  return /^[\d.\s/–-]*$/.test(title);
}
