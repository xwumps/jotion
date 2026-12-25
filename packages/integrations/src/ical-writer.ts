/**
 * iCalendar (RFC 5545) schreiben, für Kalender-Abos. Zeiten stehen in UTC, damit jede App sie ohne
 * mitgelieferte Zeitzonen-Regeln richtig umrechnet; ganztägige Termine sind reine Kalendertage.
 */
export interface IcsEvent {
  /** Bleibt über alle Abrufe gleich, sonst legen Apps den Termin doppelt an */
  uid: string;
  title: string;
  /** Ganztägig: JJJJ-MM-TT, sonst ein Zeitpunkt (ISO) */
  start: string;
  /** Ganztägig: letzter Tag (einschließlich); null: ein Tag bzw. ohne eigene Dauer */
  end: string | null;
  allDay: boolean;
  /** Letzte Änderung (ISO) */
  modified: string;
  description?: string;
  location?: string;
  url?: string;
  cancelled?: boolean;
}

const DAY_MS = 86_400_000;
/** Dauer eines Termins ohne Ende, wie im Kalender von Jotion */
const DEFAULT_MS = 60 * 60_000;

/** Text nach RFC 5545 3.3.11; andere Steuerzeichen sind nicht erlaubt */
const escape = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/\p{Cc}/gu, ' ');

/** Zeilen auf 75 Oktette umbrechen, ohne ein Zeichen (z. B. ein Emoji) zu zerteilen */
export function foldLine(line: string): string {
  if (Buffer.byteLength(line) <= 75) return line;
  let out = '';
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

const instant = (iso: string | number) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
const dayValue = (day: string) => day.slice(0, 10).replace(/-/g, '');
const nextDay = (day: string) =>
  new Date(Date.parse(`${day.slice(0, 10)}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

function eventLines(e: IcsEvent): string[] {
  let times: string[];
  if (e.allDay) {
    const last = e.end && e.end > e.start ? e.end : e.start;
    // Das Ende zählt bei ganztägigen Terminen nicht mehr dazu
    times = [
      `DTSTART;VALUE=DATE:${dayValue(e.start)}`,
      `DTEND;VALUE=DATE:${dayValue(nextDay(last))}`,
      'TRANSP:TRANSPARENT',
    ];
  } else {
    const start = Date.parse(e.start);
    const end = e.end ? Date.parse(e.end) : 0;
    times = [
      `DTSTART:${instant(start)}`,
      `DTEND:${instant(end > start ? end : start + DEFAULT_MS)}`,
    ];
  }
  return [
    'BEGIN:VEVENT',
    `UID:${escape(e.uid)}`,
    `DTSTAMP:${instant(e.modified)}`,
    `LAST-MODIFIED:${instant(e.modified)}`,
    ...times,
    `SUMMARY:${escape(e.title)}`,
    ...(e.location ? [`LOCATION:${escape(e.location)}`] : []),
    ...(e.description ? [`DESCRIPTION:${escape(e.description)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    ...(e.cancelled ? ['STATUS:CANCELLED'] : []),
    'END:VEVENT',
  ];
}

export function writeIcs(calendar: {
  name: string;
  /** Empfohlener Abstand zwischen zwei Abrufen */
  refreshMinutes: number;
  events: IcsEvent[];
}): string {
  const refresh = `PT${calendar.refreshMinutes}M`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jotion//Kalender-Abo//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `NAME:${escape(calendar.name)}`,
    `X-WR-CALNAME:${escape(calendar.name)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:${refresh}`,
    `X-PUBLISHED-TTL:${refresh}`,
    ...calendar.events.flatMap(eventLines),
    'END:VCALENDAR',
  ];
  return lines.map((l) => `${foldLine(l)}\r\n`).join('');
}
