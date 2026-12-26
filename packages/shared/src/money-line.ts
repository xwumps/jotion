/**
 * Geld in einer Zeile: "Döner 7,50 essen gestern" oder "+50 Oma" in Betrag, Text, Tag, Kategorie
 * und Konto zerlegen. Deutsch und Englisch gelten immer beide. Reine Funktion, die Vorschau im
 * Browser zeigt genau das, was gespeichert wird.
 */
import { MAX_MONEY, plusDays, type MoneyColor, type MoneyKind } from './contracts-money';
import { dayIndex, LONG_DAY, MONTH, monthOf, plusMonths, weekday, ymd } from './quick-task';

/** Kategorien für den Anfang; die Wörter helfen beim Zuordnen, solange nichts gelernt ist */
export const MONEY_STARTER: {
  de: string;
  en: string;
  icon: string;
  color: MoneyColor;
  kind: MoneyKind;
  words: string;
  /** Nur mit ausdrücklichem Plus ("+50 Oma"), sonst könnte es auch eine Ausgabe sein */
  plusOnly?: boolean;
}[] = [
  {
    de: 'Essen',
    en: 'Food',
    icon: '🍕',
    color: 'orange',
    kind: 'expense',
    words:
      'döner doener kebab pizza burger mensa kantine café cafe kaffee coffee eis bäcker bäckerei bakery restaurant mcdonalds starbucks subway snack lunch dinner breakfast mittagessen frühstück brötchen pommes sushi lieferando',
  },
  {
    de: 'Einkauf',
    en: 'Groceries',
    icon: '🛒',
    color: 'green',
    kind: 'expense',
    words:
      'rewe edeka aldi lidl penny netto kaufland dm rossmann supermarkt supermarket tesco drogerie migros coop',
  },
  {
    de: 'Unterwegs',
    en: 'Transport',
    icon: '🚌',
    color: 'blue',
    kind: 'expense',
    words:
      'bus bahn zug db fahrkarte deutschlandticket uber taxi tanken tankstelle sprit flixbus train fuel parken parking fahrrad',
  },
  {
    de: 'Freizeit',
    en: 'Leisure',
    icon: '🎮',
    color: 'purple',
    kind: 'expense',
    words:
      'kino cinema movie konzert concert steam spiel game bowling schwimmbad nintendo playstation xbox museum party',
  },
  {
    de: 'Kleidung',
    en: 'Clothes',
    icon: '👕',
    color: 'pink',
    kind: 'expense',
    words: 'zara zalando schuhe shoes hose jacke jacket shirt pullover vinted primark',
  },
  {
    de: 'Schule',
    en: 'School',
    icon: '📚',
    color: 'yellow',
    kind: 'expense',
    words: 'buch book heft hefte stifte kopien klassenfahrt taschenrechner',
  },
  {
    de: 'Geschenke',
    en: 'Gifts',
    icon: '🎁',
    color: 'red',
    kind: 'expense',
    words: 'geschenk gift present blumen flowers',
  },
  {
    de: 'Abos',
    en: 'Subscriptions',
    icon: '📱',
    color: 'brown',
    kind: 'expense',
    words: 'netflix spotify icloud disney youtube handyvertrag abo subscription prime',
  },
  {
    de: 'Sonstiges',
    en: 'Other',
    icon: '📦',
    color: 'gray',
    kind: 'expense',
    words: '',
  },
  {
    de: 'Taschengeld',
    en: 'Allowance',
    icon: '💶',
    color: 'green',
    kind: 'income',
    words: 'taschengeld allowance',
  },
  {
    de: 'Gehalt',
    en: 'Salary',
    icon: '💼',
    color: 'blue',
    kind: 'income',
    words: 'gehalt lohn salary wage wages nebenjob nachhilfe',
  },
  {
    de: 'Geschenkt',
    en: 'Received gifts',
    icon: '🎉',
    color: 'pink',
    kind: 'income',
    words: 'oma opa mama papa tante onkel geburtstag birthday grandma grandpa weihnachten',
    plusOnly: true,
  },
];

const CURRENCY =
  '€|eur|euros?|\\$|usd|dollars?|chf|franken|fr\\.|£|gbp|pfund|zł|pln|kč|czk|kr|dkk|sek|nok|₺|try';
/** 7, 7,5, 7.50, 1.234,56, 1,234.56, 1'234.50 */
const NUMBER = "(?:\\d{1,3}(?:[.,'’]\\d{3})+(?!\\d)|\\d+)(?:[.,]\\d{1,2}(?!\\d))?";

/**
 * Betrag in Cent, deutsch oder englisch geschrieben; das letzte Zeichen mit ein oder zwei Ziffern
 * dahinter ist das Komma. Vorzeichen auch hinten ("12,00-", üblich in Kontoauszügen).
 */
export function parseAmount(text: string): number | null {
  const s = text.replace(/[\s\u00a0\u202f]/g, '').replace(/[−–]/g, '-');
  const m = new RegExp(
    `^([+-])?(?:${CURRENCY})?([+-])?(${NUMBER})(?:,-+|\\.-+)?(?:${CURRENCY})?([+-])?$`,
    'i',
  ).exec(s);
  if (!m) return null;
  const digits = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(m[3]!)!;
  const whole = Number(digits[1]!.replace(/\D/g, ''));
  const value = whole * 100 + Number((digits[2] ?? '').padEnd(2, '0'));
  if (value > MAX_MONEY) return null;
  return (m[1] ?? m[2] ?? m[4]) === '-' ? -value || 0 : value;
}

/** Händler in Kurzform: "REWE Markt 1234 · Kartenzahlung" wird "rewe markt" */
export function merchantKey(note: string): string {
  return note
    .split('·')[0]!
    .toLowerCase()
    .split(/[^\p{L}\p{N}&]+/u)
    .filter((w) => w.length > 1 && !/\d/.test(w))
    .slice(0, 2)
    .join(' ')
    .slice(0, 60);
}

export interface MoneyLineContext {
  today: string;
  categories: { id: string; name: string; kind: MoneyKind }[];
  accounts: { id: string; name: string; kind: string }[];
  /** merchantKey zu Kategorie, aus früheren Buchungen */
  learned: Record<string, string>;
}
export interface MoneyLine {
  kind: 'entry' | 'transfer' | 'debt';
  /** Mit Vorzeichen; bei offenen Beträgen positiv, wenn man Geld bekommt */
  amount: number | null;
  note: string;
  day: string;
  categoryId: string | null;
  accountId: string | null;
  toAccountId: string | null;
  /** Name bei offenen Beträgen */
  person: string | null;
}

const B = '(?<![\\p{L}\\p{N}_])';
const E = '(?![\\p{L}\\p{N}_])';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** Kategorie aus Gelerntem, sonst aus bekannten Wörtern. `kind` schränkt nach dem Vorzeichen ein. */
export function guessCategory(
  note: string,
  ctx: Pick<MoneyLineContext, 'categories' | 'learned'>,
  kind: MoneyKind | null,
): string | null {
  const learned = ctx.categories.find((c) => c.id === ctx.learned[merchantKey(note)]);
  if (learned && (!kind || learned.kind === kind)) return learned.id;
  const words = note.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  for (const s of MONEY_STARTER) {
    if (kind ? s.kind !== kind : s.plusOnly) continue;
    // Lange Wörter auch als Anfang: "Dönerbude", "Kinokarte"
    const hit = s.words
      .split(' ')
      .some((h) => h && words.some((w) => w === h || (h.length > 3 && w.startsWith(h))));
    const category =
      hit &&
      ctx.categories.find(
        (c) =>
          c.kind === s.kind && [s.de, s.en].some((n) => n.toLowerCase() === c.name.toLowerCase()),
      );
    if (category) return category.id;
  }
  return null;
}

/** Zerlegt eine Zeile; `amount` ist null, solange kein Betrag dasteht. */
export function parseMoneyLine(line: string, ctx: MoneyLineContext): MoneyLine {
  const { today } = ctx;
  let text = ` ${line.replace(/[\s\u00a0]+/g, ' ').trim()} `;
  /** Erste passende Stelle übernehmen und aus dem Text nehmen; false lässt sie stehen */
  const take = (pattern: string, use: (m: RegExpExecArray) => boolean | void, flags = 'iu') => {
    const re = new RegExp(pattern, `${flags}g`);
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (use(m) === false) continue;
      text = `${text.slice(0, m.index)} \uE000 ${text.slice(m.index + m[0].length)}`;
      return true;
    }
    return false;
  };
  const clean = (s: string) =>
    s
      .replace(/\uE000/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\s+([,;:.!?)])(?=\s|$)/g, '$1')
      .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
      .trim();

  // Offene Beträge: "Leo schuldet mir 5 €", "ich schulde Leo 5", "I owe Leo 5"
  let person: string | null = null;
  let sign = 0;
  take('^ (.{1,60}?) (?:schuldet|schuldete|owes) (?:mir|me)(?: noch| still)? ', (m) => {
    person = m[1]!.trim();
    sign = 1;
  });
  if (!person)
    take(`^ (?:ich schulde|i owe)(?: noch| still)? ([\\p{L}][\\p{L}-]*)(?: noch)? `, (m) => {
      person = m[1]!;
      sign = -1;
    });

  // Tag. Ausgaben liegen meist zurück: "Montag" ist der letzte, "24.12." der nächstgelegene
  let day = today;
  const nearest = (d: number, month: number, year?: string): boolean => {
    if (year) {
      const full = ymd(year.length === 2 ? 2000 + Number(year) : Number(year), month, d);
      if (full) day = full;
      return Boolean(full);
    }
    const y = Number(today.slice(0, 4));
    const away = (x: string) => Math.abs(Date.parse(x) - Date.parse(today));
    const options = [y - 1, y, y + 1]
      .map((n) => ymd(n, month, d))
      .filter((x) => x !== null)
      .sort((a, b) => away(a) - away(b));
    if (options[0]) day = options[0];
    return Boolean(options[0]);
  };
  const ON = `(?:(?:am|vom|on|from) (?:den |the )?)?`;
  const TIME = `(?: (?:früh|morgen|mittag|nachmittag|abend|nacht|morning|evening|night)${E})?`;
  const count = (w: string) => (/^\d+$/.test(w) ? Number(w) : 1);
  const days: [string, (m: RegExpExecArray) => boolean | void][] = [
    [
      `${B}${ON}(\\d{4})-(\\d{2})-(\\d{2})${E}`,
      (m) => {
        const d = ymd(Number(m[1]), Number(m[2]), Number(m[3]));
        if (!d) return false;
        day = d;
      },
    ],
    [
      `(?<![\\p{L}\\p{N}.,])${ON}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?(?![\\d.,])`,
      (m) => nearest(Number(m[1]), Number(m[2]), m[3]),
    ],
    [
      `${B}(?:am|vom) (\\d{1,2})\\.(\\d{1,2})(?![\\d.,]| ?(?:${CURRENCY}))`,
      (m) => nearest(Number(m[1]), Number(m[2])),
    ],
    [
      `${B}${ON}(\\d{1,2})(?:\\.|st|nd|rd|th)? (?:of )?(${MONTH})${E}\\.?(?: (20\\d{2})${E})?`,
      (m) => nearest(Number(m[1]), monthOf(m[2]!), m[3]),
    ],
    [
      `${B}${ON}(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?![\\p{L}\\d.,]| ?(?:${CURRENCY}))`,
      (m) => nearest(Number(m[2]), monthOf(m[1]!)),
    ],
    [
      `${B}(?:vorgestern|(?:the )?day before yesterday)${E}`,
      () => void (day = plusDays(today, -2)),
    ],
    [`${B}(?:gestern|yesterday)${E}${TIME}`, () => void (day = plusDays(today, -1))],
    [`${B}(?:heute|today)${E}${TIME}`, () => void (day = today)],
    [`${B}(?:übermorgen)${E}`, () => void (day = plusDays(today, 2))],
    [`${B}(?:morgen|tomorrow)${E}`, () => void (day = plusDays(today, 1))],
    [
      `${B}vor (\\d{1,3}|einem|einer) (tag(?:en)?|wochen?|monat(?:en)?)${E}`,
      (m) => void (day = ago(count(m[1]!), m[2]!)),
    ],
    [
      `${B}(\\d{1,3}|an?|one) (days?|weeks?|months?) ago${E}`,
      (m) => void (day = ago(count(m[1]!), m[2]!)),
    ],
    [
      `${B}(?:am |on )?(?:(letzten|vergangenen|last) )?(${LONG_DAY})${E}${TIME}`,
      (m) => {
        const back = (weekday(today) - dayIndex(m[2]!) + 7) % 7;
        day = plusDays(today, -(back || (m[1] ? 7 : 0)));
      },
    ],
  ];
  const ago = (n: number, unit: string) =>
    /^(tag|day)/i.test(unit)
      ? plusDays(today, -n)
      : /^(woche|week)/i.test(unit)
        ? plusDays(today, -7 * n)
        : plusMonths(today, -n);
  for (const [pattern, use] of days) if (take(pattern, use)) break;

  // Betrag: mit Währung vor Vorzeichen vor Nachkommastellen vor der letzten freien Zahl
  let amount: number | null = null;
  let explicit = 0;
  const read = (raw: string) => {
    const v = parseAmount(raw);
    if (v === null || v === 0) return false;
    amount = Math.abs(v);
    explicit = /^\s*\+/.test(raw) ? 1 : /^\s*[-−–]/.test(raw) ? -1 : 0;
    return true;
  };
  const L = '(?<=[ \\uE000(])';
  const R = '(?=[ \\uE000),;!?]|\\.(?: |$))';
  const S = '[+\\-−–]';
  const amounts = [
    `${L}(?:${S} ?)?(?:${CURRENCY}) ?${NUMBER}${R}|${L}(?:${S} ?)?${NUMBER}(?:,-+)? ?(?:${CURRENCY})${R}`,
    `${L}${S} ?${NUMBER}${R}`,
    `${L}\\d+(?:[.,']\\d{3})*[.,]\\d{1,2}${R}`,
  ];
  const cent = take(`${L}(${S} ?)?(\\d{1,4}) ?(?:cents?|ct)${R}`, (m) => {
    amount = Number(m[2]);
    explicit = m[1] ? (m[1].startsWith('+') ? 1 : -1) : 0;
    return amount > 0;
  });
  if (!cent && !amounts.some((p) => take(p, (m) => read(m[0])))) {
    // Letzte Zahl: "2 Döner 15" sind 15
    const last = [...text.matchAll(new RegExp(`${L}${NUMBER}${R}`, 'gu'))].at(-1);
    if (last && read(last[0]))
      text = `${text.slice(0, last.index)} \uE000 ${text.slice(last.index + last[0].length)}`;
  }

  if (person)
    return {
      kind: 'debt',
      amount: amount === null ? null : amount * sign,
      note: clean(text).replace(/^(?:für|wegen|for)\s+/i, ''),
      day,
      categoryId: null,
      accountId: null,
      toAccountId: null,
      person,
    };

  // Längere Namen zuerst, damit "Girokonto Oma" vor "Girokonto" gewinnt
  const byLength = <T extends { name: string }>(list: T[]) =>
    [...list].filter((x) => x.name.trim()).sort((a, b) => b.name.length - a.name.length);
  let accountId: string | null = null;
  let toAccountId: string | null = null;
  const accounts = byLength(ctx.accounts);
  for (const to of accounts) {
    const target = `(?:->|→|=>|an|auf|nach|ins?|to|into)(?: (?:das|den|die|the|my))? ${escape(to.name)}${E}`;
    const from = accounts.find(
      (a) =>
        a.id !== to.id && take(`${B}(?:von |vom |from )?${escape(a.name)} ${target}`, () => {}),
    );
    if (from) accountId = from.id;
    else if (!take(`(?<=[ \\uE000])${target}(?=[ \\uE000]*$)`, () => {})) continue;
    toAccountId = to.id;
    break;
  }
  const END = '(?=[ \\uE000]*$)';
  if (!toAccountId) {
    for (const a of accounts)
      if (
        take(`(?<=[ \\uE000])@${escape(a.name)}${E}`, () => {}) ||
        take(`${B}(?:mit |von |vom |with |from )?${escape(a.name)}${END}`, () => {})
      ) {
        accountId = a.id;
        break;
      }
    const cash = ctx.accounts.find((a) => a.kind === 'cash');
    if (!accountId && cash)
      if (take(`${B}(?:in bar|bar bezahlt|bar|(?:in |paid )?cash)${END}`, () => {}))
        accountId = cash.id;
  }

  const kind = explicit ? (explicit > 0 ? 'income' : 'expense') : null;
  const fits = byLength(ctx.categories).filter((c) => !kind || c.kind === kind);
  let category: (typeof fits)[number] | null = null;
  if (!toAccountId) {
    // "#essen" oder am Ende nimmt den Namen aus dem Text, mittendrin bleibt er stehen
    category =
      fits.find((c) => take(`(?<=[ \\uE000])#${escape(c.name)}${E}`, () => {})) ??
      fits.find((c) => take(`${B}${escape(c.name)}${END}`, () => {})) ??
      fits.find((c) => new RegExp(`${B}${escape(c.name)}${E}`, 'iu').test(text)) ??
      null;
    // Zweiter Versuch: Das Konto stand vor der Kategorie ("Döner 5 Bargeld essen")
    if (category && !accountId)
      for (const a of accounts)
        if (take(`${B}${escape(a.name)}${END}`, () => {})) {
          accountId = a.id;
          break;
        }
  }
  const note = clean(text);
  const guess = category || toAccountId ? null : guessCategory(note, ctx, kind);
  category ??= ctx.categories.find((c) => c.id === guess) ?? null;
  const positive = !toAccountId && (kind ? kind === 'income' : category?.kind === 'income');
  return {
    kind: toAccountId ? 'transfer' : 'entry',
    amount: amount === null ? null : positive ? amount : -amount,
    note,
    day,
    categoryId: category?.id ?? null,
    accountId,
    toAccountId,
    person: null,
  };
}
