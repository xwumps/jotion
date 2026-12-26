/**
 * Kontoauszug als CSV lesen. Banken schreiben gern ein paar Zeilen vor die Überschriften, nutzen
 * verschiedene Trennzeichen, Zahlen- und Datumsformate; hier wird alles geraten, und die
 * Oberfläche lässt die Zuordnung der Spalten ändern. Reine Funktionen.
 */
import { parseCsv } from './csv';
import { MAX_MONEY_IMPORT } from './contracts-money';
import { parseAmount } from './money-line';
import { ymd } from './quick-task';

export const MONEY_DATE_ORDERS = ['dmy', 'mdy', 'ymd'] as const;
export type MoneyDateOrder = (typeof MONEY_DATE_ORDERS)[number];

/** Spaltennummern; null: gibt es nicht */
export interface MoneyCsvMapping {
  /** Zeile mit den Überschriften, -1 ohne */
  header: number;
  day: number | null;
  amount: number | null;
  /** Eigene Spalte für Gutschriften oder ein Kennzeichen S/H (Soll, Haben) */
  credit: number | null;
  payee: number | null;
  note: number | null;
  order: MoneyDateOrder;
}
export interface MoneyCsvRow {
  /** Kennung für die Suche nach Dubletten */
  key: string;
  day: string;
  amount: number;
  note: string;
}

/** Trennzeichen, das die meisten Zeilen gleich oft enthalten */
export function readMoneyCsv(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/, 60);
  let best = ';';
  let score = 0;
  for (const d of [';', '\t', ',']) {
    const counts = new Map<number, number>();
    for (const l of lines) {
      const n = l.replace(/"[^"]*"/g, '').split(d).length - 1;
      if (n > 0) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    // Beträge "12,50" ohne Anführungszeichen sollen das Komma nicht zum Trennzeichen machen
    const s = Math.max(0, ...[...counts].map(([n, c]) => (n + 1) * c)) * (d === ',' ? 0.9 : 1);
    if (s > score) [best, score] = [d, s];
  }
  return parseCsv(text, MAX_MONEY_IMPORT + 60, best).map((r) => r.map((c) => c.trim()));
}

/** Datum in einer festen Reihenfolge; JJJJ-MM-TT geht immer */
export function parseMoneyDay(text: string, order: MoneyDateOrder): string | null {
  const m = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?:[ T].*)?$/.exec(text.trim());
  if (!m) return null;
  const [a, b, c] = [m[1]!, m[2]!, m[3]!];
  const year = (y: string) =>
    y.length === 4 ? Number(y) : y.length === 2 ? 2000 + Number(y) : NaN;
  const [y, mo, d] =
    a.length === 4 || order === 'ymd' ? [a, b, c] : order === 'mdy' ? [c, a, b] : [c, b, a];
  const full = year(y);
  return full >= 1970 && full < 2200 ? ymd(full, Number(mo), Number(d)) : null;
}

const NAMES = {
  day: /^(buchungstag|buchungsdatum|datum|buchung$|date|booking date|transaction date|started date|completed date|valuta(datum)?|wertstellung(stag)?|value date)/i,
  credit: /^(haben|gutschrift|credit|paid in|money in|soll\/haben|s\/h|kennzeichen)/i,
  amount:
    /^(betrag|umsatz(?!typ|art)|amount|soll|lastschrift|debit|paid out|money out|value|summe)/i,
  payee:
    /(beg[üu]nstigter|zahlungspflichtiger|empf[äa]nger|auftraggeber|gegenpartei|^name|payee|merchant|counterparty|zahlungsbeteiligter)/i,
  note: /(verwendungszweck|buchungstext|beschreibung|description|reference|details|zweck|memo|^text|notiz|note)/i,
};

/** Überschriften und Spalten erraten; ohne Überschriften nach dem Inhalt */
export function guessMoneyMapping(rows: string[][]): MoneyCsvMapping {
  const find = (row: string[], re: RegExp, not: (number | null)[] = []) => {
    const i = row.findIndex((c, n) => re.test(c.trim()) && !not.includes(n));
    return i < 0 ? null : i;
  };
  const header = rows
    .slice(0, 40)
    .findIndex(
      (r) =>
        find(r, NAMES.day) !== null && (find(r, NAMES.amount) ?? find(r, NAMES.credit)) !== null,
    );
  const body = rows.slice(header + 1);
  const map: MoneyCsvMapping = {
    header,
    day: null,
    amount: null,
    credit: null,
    payee: null,
    note: null,
    order: 'dmy',
  };
  if (header >= 0) {
    const h = rows[header]!;
    map.day = find(h, NAMES.day);
    map.credit = find(h, NAMES.credit);
    map.amount = find(h, NAMES.amount, [map.credit]);
    map.payee = find(h, NAMES.payee, [map.day, map.amount, map.credit]);
    // Der Verwendungszweck sagt mehr als der Buchungstext ("Lastschrift")
    map.note =
      find(h, /verwendungszweck|description|reference|beschreibung/i, [map.payee]) ??
      find(h, NAMES.note, [map.payee, map.day, map.amount]);
  } else {
    const sample = body.slice(0, 20);
    const width = Math.max(0, ...sample.map((r) => r.length));
    const share = (i: number, ok: (v: string) => boolean) =>
      sample.filter((r) => ok(r[i] ?? '')).length / (sample.length || 1);
    for (let i = 0; i < width; i++) {
      if (map.day === null && share(i, (v) => /^\d{1,4}[./-]\d{1,2}[./-]\d{2,4}/.test(v)) > 0.7)
        map.day = i;
      else if (share(i, (v) => /[.,]\d{2}\D*$/.test(v) && parseAmount(v) !== null) > 0.7)
        map.amount ??= i;
      else if (map.payee === null && share(i, (v) => /\p{L}{2}/u.test(v)) > 0.5) map.payee = i;
      else if (map.note === null && share(i, (v) => /\p{L}{2}/u.test(v)) > 0.5) map.note = i;
    }
  }
  if (map.day !== null) {
    const values = body.map((r) => r[map.day!] ?? '');
    // Die Reihenfolge, die am meisten Zeilen versteht; bei Gleichstand die deutsche
    const count = (o: MoneyDateOrder) => values.filter((v) => parseMoneyDay(v, o)).length;
    map.order = MONEY_DATE_ORDERS.reduce((a, b) => (count(b) > count(a) ? b : a));
  }
  return map;
}

/** Zeilen mit Datum und Betrag; alles andere (Salden, Fußzeilen) zählt als übersprungen */
export function mapMoneyRows(
  rows: string[][],
  map: MoneyCsvMapping,
): { rows: MoneyCsvRow[]; skipped: number } {
  const out: MoneyCsvRow[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;
  const cell = (r: string[], i: number | null) => (i === null ? '' : (r[i] ?? '').trim());
  for (const r of rows.slice(map.header + 1)) {
    const day = parseMoneyDay(cell(r, map.day), map.order);
    let amount = parseAmount(cell(r, map.amount));
    const credit = cell(r, map.credit);
    if (/^[sh]$/i.test(credit)) {
      if (amount !== null) amount = Math.abs(amount) * (/s/i.test(credit) ? -1 : 1);
    } else if (map.credit !== null) {
      const plus = parseAmount(credit);
      amount = plus ? Math.abs(plus) : amount === null ? null : -Math.abs(amount);
    }
    if (!day || !amount) {
      skipped++;
      continue;
    }
    const parts = [cell(r, map.payee), cell(r, map.note)].map((p) => p.replace(/\s+/g, ' '));
    const note = [...new Set(parts)].filter(Boolean).join(' · ').slice(0, 300).trim();
    // Zwei gleiche Käufe am selben Tag sind zwei Buchungen, dieselbe Zeile im nächsten Auszug nicht
    const base = `${day}|${amount}|${note
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '')
      .slice(0, 120)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.push({ key: `${base}|${n}`, day, amount, note });
  }
  return { rows: out, skipped };
}

/** Text ohne Formeln für Tabellenprogramme */
export const moneyCsvText = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
/** Betrag für die Ausgabe in der Schreibweise der Sprache */
export const moneyCsvAmount = (cents: number, locale: 'de' | 'en') =>
  `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}${locale === 'de' ? ',' : '.'}${String(
    Math.abs(cents) % 100,
  ).padStart(2, '0')}`;
