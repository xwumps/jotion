import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';

/**
 * Fake-Server für die JSON-RPC-Schnittstelle von WebUntis (`/WebUntis/jsonrpc.do?school=…`).
 * Antworten und Fehlercodes folgen der offiziellen Dokumentation: Anmeldung mit Sitzung im Cookie
 * JSESSIONID, Fehler als `error` mit Code (z. B. -8504 falsche Zugangsdaten, -8520 nicht
 * angemeldet, -8509 keine Berechtigung, -7004 Datum nicht erlaubt).
 */

type Json = Record<string, unknown>;

export interface FakeUntisPeriod {
  id: number;
  date: number;
  startTime: number;
  endTime: number;
  kl?: Json[];
  te?: Json[];
  su?: Json[];
  ro?: Json[];
  lstype?: string;
  code?: string;
  lstext?: string;
  info?: string;
  substText?: string;
}

export class FakeUntis {
  private server: http.Server | null = null;
  url = '';
  school = 'beispiel-gymnasium';
  user = 'alex';
  password = 'geheim';
  /** Schüler (Typ 5) mit ID 42, Klasse 7 */
  auth: Json = { personType: 5, personId: 42, klasseId: 7 };
  subjects: Json[] = [];
  timegrid: Json[] = [];
  periods: FakeUntisPeriod[] = [];
  holidays: Json[] = [];
  examTypes: Json[] | null = null;
  exams: Record<number, Json[]> = {};
  importTime = 1_700_000_000_000;
  schoolyear: Json = { id: 1, name: '2026/2027', startDate: 20260810, endDate: 20270730 };
  /** Letztes Datum, das die Schule im Stundenplan zeigt (sonst -7004) */
  maxDate: number | null = null;
  /** Aufgerufene Methoden in Reihenfolge */
  calls: string[] = [];
  /** Parameter der Stundenplan-Abfragen */
  timetableRequests: Json[] = [];
  readonly sessions = new Set<string>();

  get endpoints(): Record<string, string> {
    return { webuntis: this.url };
  }

  /** Startet auf 127.0.0.1; ohne Port auf einem freien (E2E-Tests nutzen einen festen) */
  async start(port = 0) {
    this.server = http.createServer((req, res) => {
      void this.handle(req, res);
    });
    await new Promise<void>((r) => this.server!.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop() {
    await new Promise<void>((r) => this.server?.close(() => r()));
  }

  reset() {
    this.calls = [];
    this.timetableRequests = [];
    this.sessions.clear();
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const u = new URL(req.url ?? '/', 'http://x');
    if (req.method !== 'POST' || u.pathname !== '/WebUntis/jsonrpc.do') {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    let body: { id?: string; method?: string; params?: Json };
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as typeof body;
    } catch {
      res.writeHead(400).end();
      return;
    }
    const method = body.method ?? '';
    this.calls.push(method);
    const reply = (payload: Json, cookie?: string) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cookie) headers['Set-Cookie'] = `JSESSIONID=${cookie}; Path=/WebUntis; HttpOnly`;
      res.writeHead(200, headers).end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...payload }));
    };
    const error = (code: number, message: string) => reply({ error: { code, message } });
    if (u.searchParams.get('school') !== this.school) return error(-8500, 'invalid schoolname');

    if (method === 'authenticate') {
      const p = body.params ?? {};
      if (!p.user) return error(-8502, 'no username specified');
      if (p.user !== this.user || p.password !== this.password)
        return error(-8504, 'bad credentials');
      const sessionId = randomUUID().replace(/-/g, '').toUpperCase();
      this.sessions.add(sessionId);
      return reply({ result: { sessionId, ...this.auth } }, sessionId);
    }
    const cookie = /JSESSIONID=([A-Z0-9]+)/.exec(String(req.headers.cookie ?? ''))?.[1];
    if (!cookie || !this.sessions.has(cookie)) return error(-8520, 'not authenticated');

    const p = body.params ?? {};
    switch (method) {
      case 'logout':
        this.sessions.delete(cookie);
        return reply({ result: null });
      case 'getLatestImportTime':
        return reply({ result: this.importTime });
      case 'getCurrentSchoolyear':
        return reply({ result: this.schoolyear });
      case 'getSubjects':
        return reply({ result: this.subjects });
      case 'getTimegridUnits':
        return reply({ result: this.timegrid });
      case 'getHolidays':
        return reply({ result: this.holidays });
      case 'getTimetable': {
        const o = (p.options ?? {}) as Json;
        this.timetableRequests.push(o);
        const element = o.element as { id?: number; type?: number } | undefined;
        if (!element?.id || !element.type) return error(-32602, 'invalid params');
        const start = Number(o.startDate);
        const end = Number(o.endDate);
        if (this.maxDate !== null && start > this.maxDate) return error(-7004, 'no allowed date');
        return reply({
          result: this.periods.filter((x) => x.date >= start && x.date <= end),
        });
      }
      case 'getExamTypes':
        if (this.examTypes === null) return error(-8509, 'no right for getExamTypes()');
        return reply({ result: this.examTypes });
      case 'getExams': {
        if (this.examTypes === null) return error(-8509, 'no right for getExams()');
        const list = this.exams[Number(p.examTypeId)] ?? [];
        const start = Number(p.startDate);
        const end = Number(p.endDate);
        return reply({
          result: list.filter((x) => Number(x.date) >= start && Number(x.date) <= end),
        });
      }
      default:
        return error(-32601, 'Method not found');
    }
  }
}
