/**
 * Schnellerfassung: "Mathe S. 12 lernen morgen 18 Uhr #schule !hoch" in Titel, Datum, Uhrzeit,
 * Tags und Priorität zerlegen. Deutsche und englische Angaben gelten immer beide. Reine Funktion,
 * damit die Vorschau im Browser und das Anlegen auf dem Server dasselbe verstehen.
 */

export const QUICK_TASK_PARTS = ['date', 'tags', 'priority'] as const;
export type QuickTaskPart = (typeof QUICK_TASK_PARTS)[number];
export type QuickPriority = 'high' | 'medium' | 'low';

export interface QuickTask {
  title: string;
  /** Kalendertag JJJJ-MM-TT */
  day: string | null;
  /** Beginn HH:MM */
  time: string | null;
  /** Ende HH:MM; liegt es nicht nach dem Beginn, ist der nächste Tag gemeint */
  endTime: string | null;
  tags: string[];
  priority: QuickPriority | null;
}

export interface QuickTaskContext {
  /** Heutiger Kalendertag beim Nutzer */
  today: string;
  /** Uhrzeit beim Nutzer in Minuten seit Mitternacht (für "in 2 Stunden" und "um 7") */
  nowMinutes: number;
  /** Tag ohne Angabe im Text, z. B. der gerade gezeigte in "Mein Tag" */
  defaultDay?: string | null;
  /** Diese Angaben bleiben im Titel stehen */
  ignore?: readonly QuickTaskPart[];
}

/** Höchstens so viele Aufgaben auf einmal */
export const QUICK_TASK_MAX_LINES = 50;

const DAY_MS = 86_400_000;
const num = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const str = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const plus = (day: string, n: number) => str(num(day) + n);
const p2 = (n: number) => String(n).padStart(2, '0');
const clock = (m: number) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
/** Montag = 0 */
export const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const mondayOf = (day: string) => plus(day, -weekday(day));

/** Kalendertag, null wenn es ihn nicht gibt */
export function ymd(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}
/** Gleicher Tag n Monate später, höchstens der letzte des Monats */
export function plusMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Wortanfang und Wortende, auch bei Umlauten */
const B = '(?<![\\p{L}\\p{N}_])';
const E = '(?![\\p{L}\\p{N}_])';
const re = (s: string, flags = 'iu') => new RegExp(s, flags);

const WEEKDAYS = [
  'montag|monday',
  'dienstag|tuesday',
  'mittwoch|wednesday',
  'donnerstag|thursday',
  'freitag|friday',
  'samstag|sonnabend|saturday',
  'sonntag|sunday',
];
/** Kurzformen nur groß geschrieben und in eindeutiger Umgebung ("Do" ist auch ein Wort) */
const SHORT_DAYS = [
  'Mo|Mon',
  'Di|Tue|Tues',
  'Mi|Wed',
  'Do|Thu|Thur|Thurs',
  'Fr|Fri',
  'Sa|Sat',
  'So|Sun',
];
export const LONG_DAY = WEEKDAYS.join('|');
const SHORT_DAY = SHORT_DAYS.join('|');
export const dayIndex = (word: string) => {
  const w = word.toLowerCase();
  const find = (list: string[]) => list.findIndex((s) => s.toLowerCase().split('|').includes(w));
  const long = find(WEEKDAYS);
  return long >= 0 ? long : find(SHORT_DAYS);
};

const MONTHS = [
  'januar|jänner|january|jan',
  'februar|feber|february|feb',
  'märz|march|mär|mrz|mar',
  'april|apr',
  'mai|may',
  'juni|june|jun',
  'juli|july|jul',
  'august|aug',
  'september|sept|sep',
  'oktober|october|okt|oct',
  'november|nov',
  'dezember|december|dez|dec',
];
export const MONTH = MONTHS.join('|');
export const monthOf = (word: string) =>
  MONTHS.findIndex((s) => s.split('|').includes(word.toLowerCase())) + 1;

/** Zahlwörter 1 bis 12, deutsch und englisch */
const NUMBERS = new Map(
  [
    'ein|eine|einem|einer|einen|a|an|one',
    'zwei|two',
    'drei|three',
    'vier|four',
    'fünf|five',
    'sechs|six',
    'sieben|seven',
    'acht|eight',
    'neun|nine',
    'zehn|ten',
    'elf|eleven',
    'zwölf|twelve',
  ].flatMap((words, i) => words.split('|').map((w) => [w, i + 1] as const)),
);
const amount = (word: string) => NUMBERS.get(word.toLowerCase()) ?? Number(word);
const NUMBER = `\\d{1,3}|${[...NUMBERS.keys()].sort((a, b) => b.length - a.length).join('|')}`;

/** Tageszeiten mit Uhrzeit; ab "nachmittag" zählt "um 6" als 18 Uhr */
const PARTS: [string, number][] = [
  ['früh|morgen|morgens|morning', 8],
  ['vormittag|vormittags', 10],
  ['mittag|mittags|noon', 12],
  ['nachmittag|nachmittags|afternoon', 15],
  ['abend|abends|evening', 19],
  ['nacht|nachts|night', 22],
];
const PART = PARTS.map(([w]) => w).join('|');
const partHour = (word: string) =>
  PARTS.find(([w]) => w.split('|').includes(word.toLowerCase()))![1];

/** Wörter vor einem Datum, die mit ihm aus dem Titel verschwinden */
const PRE = `(?:(?:bis\\s+(?:zum\\s+|am\\s+)?|fällig\\s+(?:am\\s+|bis\\s+)?|am\\s+|zum\\s+|ab\\s+|für\\s+|due\\s+(?:on\\s+|by\\s+)?|on\\s+|by\\s+|until\\s+|for\\s+)(?:den\\s+|the\\s+)?|den\\s+)?`;
const NEXT = 'nächste[nrsm]?|naechste[nrsm]?|next';
const THIS = 'diese[nrsm]?|this';
const COMING = 'kommende[nrsm]?|coming';

/** Zerlegt eine Zeile. Was nicht eindeutig ist, bleibt im Titel. */
export function parseQuickTask(line: string, ctx: QuickTaskContext): QuickTask {
  const { today, nowMinutes } = ctx;
  const ignore = new Set(ctx.ignore);
  let text = ` ${line.replace(/\s+/g, ' ').trim()} `;
  /** Erste passende Stelle übernehmen und aus dem Titel nehmen; false lässt sie stehen */
  const take = (pattern: RegExp, use: (m: RegExpExecArray) => boolean | void): boolean => {
    const g = new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g');
    for (let m = g.exec(text); m; m = g.exec(text)) {
      if (use(m) === false) continue;
      text = `${text.slice(0, m.index)}\uE000${text.slice(m.index + m[0].length)}`;
      return true;
    }
    return false;
  };

  const tags: string[] = [];
  if (!ignore.has('tags'))
    while (
      take(/(?<=[\s\uE000])#(\p{L}[\p{L}\p{N}_/-]*)/u, (m) => {
        const tag = m[1]!.replace(/[-/]+$/, '');
        if (!tags.some((x) => x.toLowerCase() === tag.toLowerCase())) tags.push(tag);
      })
    );

  let priority: QuickPriority | null = null;
  if (!ignore.has('priority'))
    take(
      re(
        `(?<=[\\s\\uE000])!(?:(hoch|high|wichtig|dringend|urgent|1|!{1,2})|(mittel|normal|medium|2)|(niedrig|low|3))(?![\\p{L}\\p{N}!])`,
      ),
      (m) => void (priority = m[1] ? 'high' : m[2] ? 'medium' : 'low'),
    );

  let day: string | null = null;
  let start: number | null = null;
  let end: number | null = null;
  if (!ignore.has('date')) {
    let part: number | null = null;
    const found = (d: string | null, word?: string): boolean => {
      if (!d) return false;
      day = d;
      if (word) part = partHour(word);
      return true;
    };
    const upcoming = (i: number, sameDay = false) => {
      const diff = (i - weekday(today) + 7) % 7;
      return plus(today, diff || (sameDay ? 0 : 7));
    };
    const inWeek = (i: number, weeks: number) => plus(mondayOf(today), weeks * 7 + i);
    /** Ohne Jahr der nächste solche Tag; eine kurze Jahreszahl in der Vergangenheit ist keine */
    const calendar = (d: number, m: number, year?: string): string | null => {
      const thisYear = Number(today.slice(0, 4));
      if (year) {
        const full = ymd(year.length === 2 ? 2000 + Number(year) : Number(year), m, d);
        return full && year.length === 2 && full < today ? null : full;
      }
      const near = ymd(thisYear, m, d);
      if (near && near >= today) return near;
      // Der 29. Februar kommt erst im nächsten Schaltjahr
      for (let y = thisYear + 1; y <= thisYear + 8; y++) if (ymd(y, m, d)) return ymd(y, m, d);
      return null;
    };
    // "abends", "Abend", "in the evening" direkt hinter dem Tag
    const partAfter = `(?:\\s*(?:-|in\\s+the\\s+)?\\s*(${PART})${E})?`;
    const lead = `(?:(?:${LONG_DAY}|${SHORT_DAY})\\.?,?\\s+(?:den\\s+|the\\s+)?)?`;

    const patterns: [RegExp, (m: RegExpExecArray) => boolean][] = [
      [
        re(`${B}${PRE}(\\d{4})-(\\d{2})-(\\d{2})(?:T(?=\\d{2}:))?(?![\\d-])`),
        (m) => found(ymd(Number(m[1]), Number(m[2]), Number(m[3]))),
      ],
      [
        re(
          `(?<![\\p{L}\\p{N}_.,])${PRE}${lead}(\\d{1,2})\\.\\s?(\\d{1,2})\\.(\\d{4}|\\d{2}(?!\\s*(?:uhr|:)))?(?![\\d.])${partAfter}`,
        ),
        (m) => found(calendar(Number(m[1]), Number(m[2]), m[3]), m[4]),
      ],
      [
        re(
          `${B}(?:bis\\s+(?:zum\\s+)?|am\\s+)(?:den\\s+)?${lead}(\\d{1,2})\\.(\\d{1,2})(?![\\d.:%]|\\s*uhr)`,
        ),
        (m) => found(calendar(Number(m[1]), Number(m[2]))),
      ],
      [
        re(
          `${B}${PRE}${lead}(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})${E}\\.?(?:,?\\s+(\\d{4})(?!\\d|\\s*uhr))?${partAfter}`,
        ),
        (m) => found(calendar(Number(m[1]), monthOf(m[2]!), m[3]), m[4]),
      ],
      [
        re(
          `${B}${PRE}${lead}(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d.:])(?!\\s*uhr)(?:,?\\s+(\\d{4})(?!\\d))?`,
        ),
        (m) => found(calendar(Number(m[2]), monthOf(m[1]!), m[3])),
      ],
      [
        re(
          `${B}${PRE}(?:übermorgen|uebermorgen|(?:the\\s+)?day\\s+after\\s+tomorrow)${E}${partAfter}`,
        ),
        (m) => found(plus(today, 2), m[1]),
      ],
      [re(`${B}tonight${E}`), () => found(today, 'evening')],
      [re(`${B}this\\s+(morning|afternoon|evening)${E}`), (m) => found(today, m[1])],
      [re(`${B}${PRE}(?:heute|today)${E}${partAfter}`), (m) => found(today, m[1])],
      [
        re(
          `${B}(?:in|in\\s+den\\s+nächsten)\\s+(${NUMBER})\\s+(?:(tag(?:en)?|days?)|(wochen?|weeks?)|(monat(?:en)?|months?)|(jahr(?:en)?|years?))${E}${partAfter}`,
        ),
        (m) => {
          const n = amount(m[1]!);
          if (m[2]) return found(plus(today, n), m[6]);
          if (m[3]) return found(plus(today, 7 * n), m[6]);
          return found(plusMonths(today, m[4] ? n : 12 * n), m[6]);
        },
      ],
      [
        re(`${B}in\\s+(${NUMBER})\\s*(?:(stunden?|std|hours?|h)|(minuten?|min|minutes?))${E}\\.?`),
        (m) => {
          const n = amount(m[1]!);
          const at = nowMinutes + n * (m[2] ? 60 : 1);
          start = at % 1440;
          return found(plus(today, Math.floor(at / 1440)));
        },
      ],
      // "nächste Woche Mittwoch", "Mittwoch nächste Woche"
      [
        re(
          `${B}(?:${NEXT})\\s+(?:woche|week)\\s+(?:am\\s+|on\\s+)?(${LONG_DAY}|${SHORT_DAY})${E}${partAfter}`,
        ),
        (m) => found(inWeek(dayIndex(m[1]!), 1), m[2]),
      ],
      [
        re(
          `${B}${PRE}(${LONG_DAY}|${SHORT_DAY})\\s+(?:in\\s+der\\s+)?(?:${NEXT})\\s+(?:woche|week)${E}`,
        ),
        (m) => found(inWeek(dayIndex(m[1]!), 1)),
      ],
      [
        re(`${B}${PRE}(?:übernächste[nr]?\\s+woche|week\\s+after\\s+next)${E}`),
        () => found(inWeek(0, 2)),
      ],
      [
        re(`${B}(?:in\\s+der\\s+)?${PRE}(?:${NEXT}|${COMING})\\s+(?:woche|week)${E}`),
        () => found(inWeek(0, 1)),
      ],
      [
        re(`${B}(?:im\\s+)?${PRE}(?:${NEXT}|${COMING})\\s+(?:monat|month)${E}`),
        () => found(`${plusMonths(`${today.slice(0, 7)}-01`, 1)}`),
      ],
      [re(`${B}${PRE}(?:${NEXT})\\s+(?:wochenende|weekend)${E}`), () => found(inWeek(5, 1))],
      [
        re(
          `${B}(?:(?:bis\\s+zum|am|zum|fürs|on|by|for)\\s+(?:the\\s+)?|(?:am\\s+|on\\s+)?(?:${THIS}|${COMING})\\s+)(?:wochenende|weekend)${E}`,
        ),
        () => found(upcoming(5, true)),
      ],
      [
        re(
          `${B}${PRE}(?:(${NEXT})|(${THIS})|(${COMING}))\\s+(${LONG_DAY}|${SHORT_DAY})(?:s?${E}|(?=(?:${PART})${E}))${partAfter}`,
        ),
        (m) => {
          const i = dayIndex(m[4]!);
          return found(m[1] ? inWeek(i, 1) : upcoming(i, Boolean(m[2])), m[5]);
        },
      ],
      [
        re(`${B}${PRE}(${LONG_DAY})(?:${E}|(?=(?:${PART})${E}))${partAfter}`),
        (m) => found(upcoming(dayIndex(m[1]!)), m[2]),
      ],
      // Kurzform: nach "am"/"bis"/"on"/"by" oder am Ende, vor einer Uhrzeit, # oder !
      [
        re(`${B}(?:[Bb]is|[Aa]m|[Oo]n|[Bb]y|[Uu]ntil)\\s+(${SHORT_DAY})${E}\\.?`, 'u'),
        (m) => found(upcoming(dayIndex(m[1]!))),
      ],
      [
        re(
          `${B}(${SHORT_DAY})\\.?(?=\\s*$|,?\\s+(?:um\\s+|at\\s+)?\\d{1,2}(?::\\d{2}|\\s*(?:Uhr|am|pm))|\\s*\\uE000)`,
          'u',
        ),
        (m) => found(upcoming(dayIndex(m[1]!))),
      ],
      [re(`${B}${PRE}(?:morgen|tomorrow)${E}${partAfter}`), (m) => found(plus(today, 1), m[1])],
    ];
    for (const [pattern, use] of patterns) if (take(pattern, use)) break;

    // Uhrzeit
    const H = '([01]?\\d|2[0-3])';
    const HM = `${H}(?:[:.]([0-5]\\d))?`;
    const half = (h: number, suffix: string | undefined) =>
      !suffix ? h : h > 12 ? h : /p/i.test(suffix) ? (h % 12) + 12 : h % 12;
    const minutes = (h: string, m: string | undefined, suffix?: string) =>
      half(Number(h), suffix) * 60 + Number(m ?? 0);
    /** "heute Abend um 8" ist 20 Uhr */
    const late = (m: number) => (part !== null && part >= 15 && m < 12 * 60 ? m + 12 * 60 : m);
    const AMPM = '[ap]\\.?m\\.?';
    const PT = `(?:(?:um|gegen|ab|bis|von|at|from|by|until|@)\\s*)?`;
    const times: [RegExp, (m: RegExpExecArray) => boolean | void][] = [
      [
        re(
          `(?<![\\p{L}\\p{N}_:.,])${PT}${HM}\\s*(?:uhr)?(${AMPM})?\\s*(?:-|–|bis|to|until)\\s*${HM}\\s*(uhr|${AMPM})?(?![\\p{L}\\p{N}:])`,
        ),
        (m) => {
          const [, h1, m1, a1, h2, m2, tail] = m;
          const suffix = tail && !/uhr/i.test(tail) ? tail : undefined;
          // "S. 12-14" ist keine Uhrzeit: es braucht "Uhr", am/pm oder zweimal Minuten
          if (!tail && !(m[0].includes(':') && m1 && m2)) return false;
          end = minutes(h2!, m2, suffix);
          start = minutes(h1!, m1, a1 ?? suffix);
          if (!a1 && suffix && start >= end) start = minutes(h1!, m1, 'am');
          start = late(start);
          end = late(end);
        },
      ],
      [
        re(
          `${B}(?:um\\s+|gegen\\s+|at\\s+)?(?:(halb|half\\s+past)|(viertel\\s+nach|quarter\\s+past)|(viertel\\s+vor|quarter\\s+to))\\s+(1[0-2]|[1-9])(?![\\d:.]\\d)${E}(?:\\s+uhr)?`,
        ),
        (m) => {
          const h = Number(m[4]) * 60;
          const shift = m[1] ? (/^halb$/i.test(m[1]) ? -30 : 30) : m[2] ? 15 : -15;
          start = late(h + shift);
        },
      ],
      [
        re(`(?<![\\p{L}\\p{N}_:.,])${PT}${HM}\\s*(${AMPM})(?![\\p{L}\\p{N}])`),
        (m) => void (start = minutes(m[1]!, m[2], m[3])),
      ],
      [
        re(`(?<![\\p{L}\\p{N}_:.,])${PT}${HM}\\s*uhr(?:\\s*([0-5]\\d)(?!\\d))?${E}`),
        (m) => void (start = late(minutes(m[1]!, m[2] ?? m[3]))),
      ],
      [
        re(`(?<![\\p{L}\\p{N}_:.,/])${PT}${H}:([0-5]\\d)(?![\\p{L}\\p{N}:])`),
        (m) => void (start = late(minutes(m[1]!, m[2]))),
      ],
      [
        re(
          `${B}(?:um|at|gegen)\\s+${H}(?![\\d.:,]\\d|\\p{L}|\\d|\\s*(?:€|%|\\$|euro|prozent|percent))`,
        ),
        (m) => void (start = late(minutes(m[1]!, undefined))),
      ],
      [re(`${B}(?:at\\s+)?(?:mittags|noon)${E}`), () => void (start = 12 * 60)],
    ];
    if (start === null) for (const [pattern, use] of times) if (take(pattern, use)) break;
    if (start === null && part !== null) start = part * 60;
    if (day === null && start !== null)
      day = ctx.defaultDay ?? (start <= nowMinutes ? plus(today, 1) : today);
  }

  const title = text
    .replace(/\uE000/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;:.!?)])(?=\s|$)/g, '$1')
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
    .trim();
  return {
    // Steht nur ein Datum da, ist es auch der Titel
    title: title || line.trim(),
    day: day ?? ctx.defaultDay ?? null,
    time: start === null ? null : clock(start),
    endTime: end === null ? null : clock(end),
    tags,
    priority,
  };
}

/** Mehrere Zeilen sind mehrere Aufgaben; Listenzeichen aus kopierten Listen fallen weg */
export function splitQuickTasks(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) =>
      l.replace(/^\s*(?:[-*•](?:\s+|$))?(?:\[[ xX]?\]\s*)?(?:\d{1,2}[.)]\s+(?=\D))?/, '').trim(),
    )
    .filter(Boolean);
}
