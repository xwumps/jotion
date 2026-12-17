import { guard } from './guard';
import { zonedToUtc } from './ical';
import { endpoint, record } from './rest';
import {
  ConnectorError,
  type ConnectorContext,
  type ConnectorDefinition,
  type ExternalRecord,
  type ExternalSource,
  type FieldValue,
  type PullResult,
  type SourceOptions,
} from './sdk';

/**
 * WebUntis über die offizielle JSON-RPC-Schnittstelle (`/WebUntis/jsonrpc.do?school=…`).
 * Nur lesend und nur dokumentierte Methoden: authenticate, logout, getSubjects, getTimegridUnits,
 * getTimetable, getHolidays, getExamTypes, getExams, getLatestImportTime.
 *
 * Quellen einer Verbindung:
 *  - subjects: Fächer aus dem eigenen Stundenplan (nie gelöscht, nur ergänzt)
 *  - lessons: Stunden im Zeitfenster mit Entfall, Vertretung, Raumänderung
 *  - holidays: Ferien und freie Tage
 *  - exams: Klausuren, nur wenn die Schule sie für das Konto freigibt
 *
 * Stunden und Fächer werden über das Kürzel des Fachs verknüpft (Untis vergibt bei jedem Import
 * neue IDs), Stunden über Datum, Beginn und Fach erkannt.
 */

export const UNTIS_SOURCES = {
  subjects: 'subjects',
  lessons: 'lessons',
  holidays: 'holidays',
  exams: 'exams',
} as const;

/** Statuswerte einer Stunde (Optionsnamen in der Datenbank) */
export const LESSON_STATUS = {
  normal: 'Normal',
  cancelled: 'Entfall',
  substitution: 'Vertretung',
  roomChange: 'Raumänderung',
  additional: 'Zusatzstunde',
  exam: 'Prüfung',
} as const;

/** Wird der Stand höchstens so lange nicht neu geladen, wenn sich der Import nicht änderte */
const UNCHANGED_MAX_MS = 30 * 60_000;
/** Stundenplan in Abschnitten abfragen (manche Schulen begrenzen den Zeitraum je Anfrage) */
const CHUNK_DAYS = 28;
const DAY_MS = 86_400_000;

/** Fehlercodes der JSON-RPC-Schnittstelle */
const ERR_BAD_CREDENTIALS = -8504;
const ERR_NO_USER = -8502;
const ERR_NOT_AUTHENTICATED = -8520;
const ERR_UNKNOWN_SCHOOL = -8500;
const ERR_NO_RIGHT = -8509;
const ERR_NO_ALLOWED_DATE = -7004;

class UntisRpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

// ------------------------------------------------------------------ Adresse

/**
 * Server und Schule aus der Adresse der Anmeldeseite, z. B.
 * https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium#/basic/login
 * (die Schule darf auch im Teil nach # stehen).
 */
export function parseUntisUrl(raw: string): { server: string; school: string } {
  let s = raw.trim();
  if (!s) throw new ConnectorError('config', 'Adresse der WebUntis-Anmeldeseite fehlt');
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new ConnectorError('config', 'Keine gültige Adresse der WebUntis-Anmeldeseite');
  }
  if (u.protocol !== 'https:') throw new ConnectorError('config', 'WebUntis-Adresse: nur https');
  if (u.username || u.password)
    throw new ConnectorError('config', 'Zugangsdaten bitte nicht in die Adresse schreiben');
  let school = u.searchParams.get('school') ?? '';
  if (!school) {
    const q = u.hash.indexOf('?');
    if (q >= 0) school = new URLSearchParams(u.hash.slice(q + 1)).get('school') ?? '';
  }
  school = school.trim();
  if (!school)
    throw new ConnectorError(
      'config',
      'In der Adresse fehlt die Schule (…?school=…). Bitte die Adresse der Anmeldeseite deiner Schule kopieren.',
    );
  if (school.length > 100) throw new ConnectorError('config', 'Schulname ist zu lang');
  return { server: u.hostname.toLowerCase(), school };
}

// ------------------------------------------------------------------ JSON-RPC

interface AuthResult {
  sessionId: string;
  personType?: number;
  personId?: number;
  klasseId?: number;
}

/** Eine angemeldete Sitzung; nach dem Abruf immer abmelden. */
class UntisSession {
  private sessionId: string | null = null;
  private seq = 0;
  auth: AuthResult | null = null;

  constructor(
    private readonly ctx: ConnectorContext,
    private readonly server: string,
    private readonly school: string,
  ) {}

  private url() {
    const base = endpoint(this.ctx, 'webuntis', `https://${this.server}`);
    return `${base}/WebUntis/jsonrpc.do?school=${encodeURIComponent(this.school)}`;
  }

  async call<T>(method: string, params: unknown = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.sessionId) headers.Cookie = `JSESSIONID=${this.sessionId}`;
    const res = await guard(() =>
      this.ctx.http.fetch(this.url(), {
        method: 'POST',
        headers,
        body: JSON.stringify({ id: String(++this.seq), method, params, jsonrpc: '2.0' }),
      }),
    );
    if (res.status === 404)
      throw new ConnectorError('config', 'WebUntis: Adresse nicht gefunden (Server prüfen)');
    if (res.status === 429 || res.status >= 500)
      throw new ConnectorError(
        'network',
        `WebUntis: vorübergehend nicht verfügbar (Status ${res.status})`,
      );
    if (res.status !== 200)
      throw new ConnectorError('protocol', `WebUntis: unerwartete Antwort (Status ${res.status})`);
    if (res.truncated) throw new ConnectorError('protocol', 'WebUntis: Antwort zu groß');
    let json: { result?: T; error?: { code?: number; message?: string } };
    try {
      json = JSON.parse(res.body.toString('utf8')) as typeof json;
    } catch {
      throw new ConnectorError(
        'protocol',
        'WebUntis: keine gültige Antwort (ist die Adresse die Anmeldeseite von WebUntis?)',
      );
    }
    if (json.error)
      throw new UntisRpcError(Number(json.error.code ?? 0), str(json.error.message) || 'Fehler');
    return json.result as T;
  }

  async login(username: string, password: string) {
    try {
      this.auth = await this.call<AuthResult>('authenticate', {
        user: username,
        password,
        client: 'Jotion',
      });
    } catch (err) {
      throw untisError(err);
    }
    if (!this.auth?.sessionId)
      throw new ConnectorError('protocol', 'WebUntis: Anmeldung ohne Sitzung beantwortet');
    this.sessionId = this.auth.sessionId;
  }

  async logout() {
    if (!this.sessionId) return;
    try {
      await this.call('logout');
    } catch {
      /* Sitzung läuft ohnehin ab */
    }
    this.sessionId = null;
  }

  /** Element des eigenen Stundenplans: Schüler (Typ 5), sonst die Klasse (Typ 1) */
  element(): { id: number; type: number } {
    const a = this.auth;
    if (a?.personType === 5 && a.personId) return { id: a.personId, type: 5 };
    if (a?.klasseId) return { id: a.klasseId, type: 1 };
    if (a?.personType && a.personId && [1, 2].includes(a.personType))
      return { id: a.personId, type: a.personType };
    throw new ConnectorError(
      'config',
      'WebUntis: Für dieses Konto gibt es keinen eigenen Stundenplan (Schüler- oder Klassenkonto nötig)',
    );
  }
}

/** Fehler der Schnittstelle in Connector-Fehler (Anmeldung, Konfiguration, Rechte). */
function untisError(err: unknown): Error {
  if (!(err instanceof UntisRpcError)) return err as Error;
  if ([ERR_BAD_CREDENTIALS, ERR_NO_USER, ERR_NOT_AUTHENTICATED].includes(err.code))
    return new ConnectorError(
      'auth',
      'WebUntis: Benutzername oder Passwort falsch (Konten mit Anmeldung über die Schule oder Zwei-Faktor gehen nicht)',
    );
  if (err.code === ERR_UNKNOWN_SCHOOL)
    return new ConnectorError('config', 'WebUntis: Schule nicht gefunden (Adresse prüfen)');
  if (err.code === ERR_NO_RIGHT)
    return new ConnectorError('config', 'WebUntis: Die Schule gibt diese Daten nicht frei');
  return new ConnectorError('protocol', `WebUntis: ${err.message} (${err.code})`);
}

async function withSession<T>(
  ctx: ConnectorContext,
  fn: (s: UntisSession) => Promise<T>,
): Promise<T> {
  const { server, school } = parseUntisUrl(str(ctx.config.loginUrl));
  const username = str(ctx.config.username);
  const password = ctx.secrets.password ?? '';
  if (!username || !password)
    throw new ConnectorError('auth', 'WebUntis: Benutzername und Passwort angeben');
  const s = new UntisSession(ctx, server, school);
  await s.login(username, password);
  try {
    return await fn(s);
  } catch (err) {
    throw untisError(err);
  } finally {
    await s.logout();
  }
}

// ------------------------------------------------------------------ Daten

interface UntisSubject {
  id: number;
  name: string;
  longName?: string;
  foreColor?: string;
  backColor?: string;
}
interface UntisElement {
  id: number;
  name?: string;
  longname?: string;
  orgid?: number;
  orgname?: string;
}
export interface UntisPeriod {
  id: number;
  date: number;
  startTime: number;
  endTime: number;
  kl?: UntisElement[];
  te?: UntisElement[];
  su?: UntisElement[];
  ro?: UntisElement[];
  lstype?: string;
  code?: string;
  lstext?: string;
  info?: string;
  substText?: string;
  activityType?: string;
  sg?: string;
}
interface TimegridDay {
  day: number;
  timeUnits: { name?: string; startTime: number; endTime: number }[];
}
interface UntisHoliday {
  id: number;
  name: string;
  longName?: string;
  startDate: number;
  endDate: number;
}
interface UntisExamType {
  id: number;
  name?: string;
  longName?: string;
}
interface UntisExam {
  id: number;
  subject?: number;
  date: number;
  startTime: number;
  endTime: number;
  rooms?: number[];
  teachers?: number[];
  name?: string;
  text?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** 20261112 → 2026-11-12 */
export const untisDay = (d: number) => {
  const s = String(d);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};
const toUntisDate = (iso: string) => Number(iso.slice(0, 10).replace(/-/g, ''));
/** 745 → 07:45 */
export const untisTime = (t: number) => `${pad(Math.floor(t / 100))}:${pad(t % 100)}`;

/** Ortszeit der Schule (Zeitzone des Servers) als UTC-ISO */
function instantOf(ctx: ConnectorContext, date: number, time: number): string {
  const s = String(date);
  const ms = zonedToUtc(
    Number(s.slice(0, 4)),
    Number(s.slice(4, 6)),
    Number(s.slice(6, 8)),
    Math.floor(time / 100),
    time % 100,
    0,
    ctx.timeZone,
  );
  return new Date(ms).toISOString();
}

/** Zeitfenster in Tagen der Schule (YYYY-MM-DD) */
function windowDays(ctx: ConnectorContext, options: SourceOptions) {
  const now = ctx.now();
  return {
    from: new Date(now - options.windowPastDays * DAY_MS).toISOString().slice(0, 10),
    to: new Date(now + options.windowFutureDays * DAY_MS).toISOString().slice(0, 10),
  };
}

async function timetable(
  s: UntisSession,
  from: string,
  to: string,
): Promise<{ periods: UntisPeriod[]; until: string }> {
  const element = s.element();
  const out: UntisPeriod[] = [];
  let start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  let until = to;
  while (start <= end) {
    const chunkEnd = Math.min(end, start + (CHUNK_DAYS - 1) * DAY_MS);
    const a = new Date(start).toISOString().slice(0, 10);
    const b = new Date(chunkEnd).toISOString().slice(0, 10);
    try {
      const list = await s.call<UntisPeriod[]>('getTimetable', {
        options: {
          element,
          startDate: toUntisDate(a),
          endDate: toUntisDate(b),
          showInfo: true,
          showSubstText: true,
          showLsText: true,
          showStudentgroup: true,
          klasseFields: ['id', 'name', 'longname'],
          roomFields: ['id', 'name', 'longname'],
          subjectFields: ['id', 'name', 'longname'],
          teacherFields: ['id', 'name', 'longname'],
        },
      });
      if (Array.isArray(list)) out.push(...list);
    } catch (err) {
      // Zeitraum liegt außerhalb dessen, was die Schule zeigt: Rest überspringen
      if (err instanceof UntisRpcError && err.code === ERR_NO_ALLOWED_DATE) {
        until = new Date(start - DAY_MS).toISOString().slice(0, 10);
        break;
      }
      throw err;
    }
    start = chunkEnd + DAY_MS;
  }
  return { periods: out, until };
}

const elementName = (e: UntisElement) => str(e.longname) || str(e.name);

/** Name eines Elements, auch für ursprüngliche Lehrkräfte und Räume (nur ID) */
function names(list: UntisElement[] | undefined, known: Map<number, string>, short = false) {
  return (list ?? [])
    .map((e) => (short ? str(e.name) || elementName(e) : elementName(e)) || known.get(e.id) || '')
    .filter(Boolean);
}
function originals(list: UntisElement[] | undefined, known: Map<number, string>) {
  return (list ?? [])
    .filter((e) => e.orgid || e.orgname)
    .map((e) => str(e.orgname) || (e.orgid ? (known.get(e.orgid) ?? '') : ''))
    .filter(Boolean);
}

/** Status einer Stunde aus Code, Art und geänderten Elementen. */
export function lessonStatus(p: UntisPeriod): string {
  if (p.code === 'cancelled') return LESSON_STATUS.cancelled;
  if (p.lstype === 'ex') return LESSON_STATUS.exam;
  if ((p.te ?? []).some((e) => e.orgid || e.orgname)) return LESSON_STATUS.substitution;
  if ((p.ro ?? []).some((e) => e.orgid || e.orgname)) return LESSON_STATUS.roomChange;
  if (p.code === 'irregular')
    return p.substText ? LESSON_STATUS.substitution : LESSON_STATUS.additional;
  return LESSON_STATUS.normal;
}

/** Schlüssel eines Fachs: Kürzel (bleibt über Importe gleich) */
const subjectKey = (e: UntisElement | undefined, subjects: Map<number, UntisSubject>) =>
  (e ? str(e.name) || str(subjects.get(e.id)?.name) : '') || '';

function subjectTitle(e: UntisElement | undefined, subjects: Map<number, UntisSubject>) {
  if (!e) return '';
  const s = subjects.get(e.id);
  return str(e.longname) || str(s?.longName) || str(e.name) || str(s?.name);
}

/** Untis-Farbe (hex ohne #) */
const color = (c: string | undefined) =>
  c && /^[0-9a-f]{6}$/i.test(c) ? `#${c.toLowerCase()}` : null;

function periodNumbers(p: UntisPeriod, grid: TimegridDay[]) {
  const weekday = new Date(`${untisDay(p.date)}T12:00:00Z`).getUTCDay() + 1;
  const units = grid.find((g) => g.day === weekday)?.timeUnits ?? grid[0]?.timeUnits ?? [];
  const num = (i: number) => {
    const n = Number.parseInt(str(units[i]?.name), 10);
    return Number.isFinite(n) ? n : i + 1;
  };
  const a = units.findIndex((u) => u.startTime === p.startTime);
  const b = units.findIndex((u) => u.endTime === p.endTime);
  return {
    period: a >= 0 ? num(a) : null,
    periodEnd: b >= 0 ? num(b) : a >= 0 ? num(a) : null,
  };
}

/** Datensätze der Stunden. Gleiche Stunde (Datum, Beginn, Fach) bekommt ein ~2, ~3 … */
export function lessonRecords(
  ctx: ConnectorContext,
  periods: UntisPeriod[],
  subjects: Map<number, UntisSubject>,
  grid: TimegridDay[],
): ExternalRecord[] {
  const teachers = new Map<number, string>();
  const rooms = new Map<number, string>();
  for (const p of periods) {
    for (const e of p.te ?? []) if (elementName(e)) teachers.set(e.id, elementName(e));
    for (const e of p.ro ?? []) if (str(e.name)) rooms.set(e.id, str(e.name));
  }
  const sorted = [...periods].sort(
    (a, b) => a.date - b.date || a.startTime - b.startTime || a.id - b.id,
  );
  const seen = new Map<string, number>();
  const out: ExternalRecord[] = [];
  for (const p of sorted) {
    if (p.lstype && !['ls', 'ex'].includes(p.lstype)) continue;
    const su = p.su?.[0];
    const key = subjectKey(su, subjects);
    const day = untisDay(p.date);
    const base = `${day}T${untisTime(p.startTime)}|${key || str(p.lstext) || p.id}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const status = lessonStatus(p);
    const { period, periodEnd } = periodNumbers(p, grid);
    const title = subjectTitle(su, subjects) || str(p.lstext) || 'Stunde';
    const fields: Record<string, FieldValue> = {
      title,
      date: {
        start: instantOf(ctx, p.date, p.startTime),
        end: instantOf(ctx, p.date, p.endTime),
        hasTime: true,
      },
      subject: key || null,
      subjectName: title,
      subjectShort: key || null,
      period,
      periodEnd,
      teachers: names(p.te, teachers),
      teacherShort: names(p.te, teachers, true),
      rooms: names(p.ro, rooms, true),
      classes: (p.kl ?? []).map((e) => str(e.name)).filter(Boolean),
      status,
      cancelled: status === LESSON_STATUS.cancelled,
      originalTeachers: originals(p.te, teachers),
      originalRooms: originals(p.ro, rooms),
      substitutionText: str(p.substText) || null,
      info: str(p.info) || null,
      lessonText: str(p.lstext) || null,
      description:
        [str(p.substText), str(p.info), str(p.lstext)].filter(Boolean).join('\n') || null,
    };
    out.push(record('lesson', n > 1 ? `${base}~${n}` : base, fields, null));
  }
  return out;
}

/** Fächer, die im eigenen Stundenplan vorkommen */
export function subjectRecords(
  periods: UntisPeriod[],
  subjects: Map<number, UntisSubject>,
): ExternalRecord[] {
  const byKey = new Map<string, { su: UntisElement; teachers: Map<string, number> }>();
  for (const p of periods) {
    if (p.lstype && !['ls', 'ex'].includes(p.lstype)) continue;
    for (const su of p.su ?? []) {
      const key = subjectKey(su, subjects);
      if (!key) continue;
      const entry = byKey.get(key) ?? { su, teachers: new Map<string, number>() };
      // Eigentliche Lehrkraft: bei Vertretung die ursprüngliche; ausgefallene Stunden zählen
      // nur, wenn es sonst keine gibt (stabil, auch wenn im Fenster vieles ausfällt)
      const weight = p.code === 'cancelled' ? 1 : 1000;
      for (const t of p.te ?? []) {
        const name = str(t.orgname) || (t.orgid ? '' : elementName(t));
        if (name) entry.teachers.set(name, (entry.teachers.get(name) ?? 0) + weight);
      }
      byKey.set(key, entry);
    }
  }
  return [...byKey.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, { su, teachers }]) => {
      const s = subjects.get(su.id);
      const fields: Record<string, FieldValue> = {
        title: subjectTitle(su, subjects) || key,
        shortName: key,
        longName: str(s?.longName) || str(su.longname) || null,
        color: color(s?.backColor),
        teachers: [...teachers.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n),
      };
      return record('subject', key, fields, null);
    });
}

export function holidayRecords(list: UntisHoliday[]): ExternalRecord[] {
  return list
    .filter((h) => h.startDate && h.endDate)
    .map((h) => {
      const start = untisDay(h.startDate);
      const end = untisDay(h.endDate);
      const fields: Record<string, FieldValue> = {
        title: str(h.longName) || str(h.name) || 'Ferien',
        date: { start, end: end > start ? end : null, hasTime: false },
        shortName: str(h.name) || null,
      };
      return record('event', `${start}|${str(h.name) || h.id}`, fields, null);
    });
}

// ------------------------------------------------------------------ Abrufe

type PlanCursor = { importTime?: number; at?: number; from?: string; to?: string };

async function subjectMap(s: UntisSession) {
  const list = await s.call<UntisSubject[]>('getSubjects');
  return new Map((Array.isArray(list) ? list : []).map((x) => [x.id, x]));
}

/**
 * Fächer oder Stunden. Hat sich der Import der Schule nicht geändert und liegt der letzte
 * Abruf weniger als 30 Minuten zurück, bleibt es bei einer einzigen kleinen Anfrage.
 */
async function pullPlan(
  ctx: ConnectorContext,
  which: 'subjects' | 'lessons',
  options: SourceOptions,
  cursor: PlanCursor | null,
): Promise<PullResult> {
  const { from, to } = windowDays(ctx, options);
  return withSession(ctx, async (s) => {
    let importTime: number | undefined;
    try {
      const t = await s.call<number>('getLatestImportTime');
      if (typeof t === 'number') importTime = t;
    } catch {
      /* nicht jede Schule erlaubt die Abfrage; dann immer laden */
    }
    if (
      importTime !== undefined &&
      cursor?.importTime === importTime &&
      cursor.from === from &&
      cursor.to === to &&
      typeof cursor.at === 'number' &&
      ctx.now() - cursor.at < UNCHANGED_MAX_MS
    )
      return { records: [], deletedRefs: [], refreshedRefs: [], complete: false, cursor };
    const subjects = await subjectMap(s);
    const { periods } = await timetable(s, from, to);
    const next: PlanCursor = { importTime, at: ctx.now(), from, to };
    if (which === 'subjects')
      // Fächer werden nie gelöscht: in Ferien oder Klausurphasen fehlen sie nur im Fenster
      return {
        records: subjectRecords(periods, subjects),
        deletedRefs: [],
        refreshedRefs: [],
        complete: false,
        cursor: next,
      };
    const grid = await s.call<TimegridDay[]>('getTimegridUnits').catch(() => []);
    return {
      records: lessonRecords(ctx, periods, subjects, Array.isArray(grid) ? grid : []),
      deletedRefs: [],
      refreshedRefs: [],
      // Fehlende Stunden im Fenster sind aus dem Plan genommen
      complete: true,
      windowStart: new Date(`${from}T00:00:00Z`).toISOString(),
      cursor: next,
    };
  });
}

async function pullHolidays(ctx: ConnectorContext): Promise<PullResult> {
  return withSession(ctx, async (s) => {
    const list = await s.call<UntisHoliday[]>('getHolidays');
    return {
      records: holidayRecords(Array.isArray(list) ? list : []),
      deletedRefs: [],
      refreshedRefs: [],
      complete: true,
      cursor: null,
    };
  });
}

async function examTypes(s: UntisSession): Promise<UntisExamType[] | null> {
  try {
    const list = await s.call<UntisExamType[]>('getExamTypes');
    return Array.isArray(list) ? list : [];
  } catch (err) {
    if (err instanceof UntisRpcError && err.code === ERR_NO_RIGHT) return null;
    throw err;
  }
}

export function examRecords(
  ctx: ConnectorContext,
  exams: { exam: UntisExam; type: UntisExamType }[],
  subjects: Map<number, UntisSubject>,
): ExternalRecord[] {
  const seen = new Map<string, number>();
  return exams
    .sort((a, b) => a.exam.date - b.exam.date || a.exam.startTime - b.exam.startTime)
    .map(({ exam, type }) => {
      const su = exam.subject ? subjects.get(exam.subject) : undefined;
      const key = str(su?.name);
      const subjectName = str(su?.longName) || key;
      const typeName = str(type.longName) || str(type.name) || 'Prüfung';
      const base = `${untisDay(exam.date)}T${untisTime(exam.startTime)}|${key || exam.id}|${str(type.name) || type.id}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const fields: Record<string, FieldValue> = {
        title: [subjectName, typeName].filter(Boolean).join(': '),
        date: {
          start: instantOf(ctx, exam.date, exam.startTime),
          end: instantOf(ctx, exam.date, exam.endTime),
          hasTime: true,
        },
        subject: key || null,
        subjectName: subjectName || null,
        examType: typeName,
        description: str(exam.text) || str(exam.name) || null,
      };
      return record('exam', n > 1 ? `${base}~${n}` : base, fields, null);
    });
}

async function pullExams(ctx: ConnectorContext, options: SourceOptions): Promise<PullResult> {
  const { from, to } = windowDays(ctx, options);
  return withSession(ctx, async (s) => {
    const types = await examTypes(s);
    if (types === null)
      throw new ConnectorError(
        'config',
        'WebUntis: Klausuren sind für dieses Konto nicht freigegeben',
      );
    const subjects = await subjectMap(s);
    const exams: { exam: UntisExam; type: UntisExamType }[] = [];
    for (const type of types) {
      const list = await s.call<UntisExam[]>('getExams', {
        examTypeId: type.id,
        startDate: toUntisDate(from),
        endDate: toUntisDate(to),
      });
      for (const exam of Array.isArray(list) ? list : []) exams.push({ exam, type });
    }
    return {
      records: examRecords(ctx, exams, subjects),
      deletedRefs: [],
      refreshedRefs: [],
      complete: true,
      windowStart: new Date(`${from}T00:00:00Z`).toISOString(),
      cursor: null,
    };
  });
}

// ------------------------------------------------------------------ Connector

async function discover(
  ctx: ConnectorContext,
): Promise<{ label: string; sources: ExternalSource[] }> {
  return withSession(ctx, async (s) => {
    s.element();
    let year = '';
    try {
      const y = await s.call<{ name?: string }>('getCurrentSchoolyear');
      year = str(y?.name);
    } catch {
      /* optional */
    }
    const sources: ExternalSource[] = [
      {
        remoteId: UNTIS_SOURCES.subjects,
        name: 'Fächer',
        kinds: ['subject'],
        options: { windowPastDays: 7, windowFutureDays: 35 },
      },
      {
        remoteId: UNTIS_SOURCES.lessons,
        name: 'Stundenplan',
        kinds: ['lesson'],
        options: { windowPastDays: 7, windowFutureDays: 35 },
      },
      { remoteId: UNTIS_SOURCES.holidays, name: 'Ferien', kinds: ['event'] },
    ];
    if ((await examTypes(s)) !== null)
      sources.push({
        remoteId: UNTIS_SOURCES.exams,
        name: 'Klausuren',
        kinds: ['exam'],
        options: { windowPastDays: 30, windowFutureDays: 180 },
      });
    const { school } = parseUntisUrl(str(ctx.config.loginUrl));
    const label = `${str(ctx.config.username)} (${school}${year ? `, ${year}` : ''})`;
    return { label, sources };
  });
}

export const webuntisConnector: ConnectorDefinition = {
  type: 'webuntis',
  displayName: 'WebUntis',
  authKind: 'basic',
  configFields: ['loginUrl', 'username'],
  secretFields: ['password'],
  capabilities: { kinds: ['subject', 'lesson', 'event', 'exam'], incremental: false, write: false },
  validateConfig(config) {
    const loginUrl = str(config.loginUrl);
    const { server, school } = parseUntisUrl(loginUrl);
    const username = str(config.username);
    if (!username) throw new ConnectorError('config', 'Benutzername fehlt');
    if (username.length > 200) throw new ConnectorError('config', 'Benutzername ist zu lang');
    return {
      loginUrl: `https://${server}/WebUntis/?school=${encodeURIComponent(school)}`,
      username,
    };
  },
  async testConnection(ctx) {
    const { label, sources } = await discover(ctx);
    return {
      accountLabel: label,
      sources,
      capabilities: { exams: sources.some((s) => s.remoteId === UNTIS_SOURCES.exams) },
    };
  },
  async discoverSources(ctx) {
    return (await discover(ctx)).sources;
  },
  pull(ctx, source, cursor) {
    switch (source.remoteId) {
      case UNTIS_SOURCES.subjects:
      case UNTIS_SOURCES.lessons:
        return pullPlan(ctx, source.remoteId, source.options, cursor as PlanCursor | null);
      case UNTIS_SOURCES.holidays:
        return pullHolidays(ctx);
      case UNTIS_SOURCES.exams:
        return pullExams(ctx, source.options);
      default:
        throw new ConnectorError('not_found', 'WebUntis: unbekannte Quelle');
    }
  },
};
