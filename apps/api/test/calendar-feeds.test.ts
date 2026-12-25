import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { parseIcs } from '@jotion/integrations';
import { FakeUntis } from '@jotion/integrations/testing';
import type { CalendarFeedsDto, CreatedCalendarFeedDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { redactUrl } from '../src/logger';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Kalender-Abo (iCal): öffentliche geheime Adresse mit den aktuellen Rechten des Besitzers */
let app: NestFastifyApplication;
let prisma: PrismaClient;
let owner: Client;
let ownerId: string;
let member: Client;
let memberId: string;
let ws: string;
let untis: FakeUntis;

beforeAll(async () => {
  untis = new FakeUntis();
  await untis.start();
  process.env.JOTION_SSRF_ALLOWLIST = '127.0.0.1';
  process.env.JOTION_INTEGRATION_ENDPOINTS = JSON.stringify(untis.endpoints);
  ({ app, db: prisma } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
  await untis?.stop();
  delete process.env.JOTION_INTEGRATION_ENDPOINTS;
});
beforeEach(async () => {
  await resetState(app);
  untis.reset();
  const o = await setupOwner(app);
  owner = o.client;
  ownerId = o.userId;
  ws = o.workspaceId;
  const m = await addMember(app, owner, ws, 'member@test.local');
  member = m.client;
  memberId = m.userId;
});

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const base = () => `/api/workspaces/${ws}/calendar-feeds`;

async function database(title: string, scope: 'PRIVATE' | 'TEAM' = 'PRIVATE') {
  const d = (await owner.post(`/api/workspaces/${ws}/databases`, { scope, title })).body;
  const date = (
    await owner.post(`/api/databases/${d.id}/properties`, { name: 'Fällig', type: 'date' })
  ).body;
  const done = (
    await owner.post(`/api/databases/${d.id}/properties`, { name: 'Erledigt', type: 'checkbox' })
  ).body;
  const add = async (name: string, value: object, extra: object = {}) =>
    (
      await owner.post(`/api/databases/${d.id}/rows`, {
        title: name,
        values: { [date.id]: value, ...extra },
      })
    ).body as { id: string };
  return { id: d.id as string, date: date.id as string, done: done.id as string, add };
}
async function feed(c: Client, databaseId: string | null = null, name = 'Handy') {
  const r = await c.post(base(), { name, databaseId });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as CreatedCalendarFeedDto;
}
/** Abruf wie von einer Kalender-App: ohne Anmeldung */
const fetchIcs = async (url: string, headers: Record<string, string> = {}) => {
  const r = await app.inject({ method: 'GET', url: new URL(url).pathname, headers });
  return { status: r.statusCode, headers: r.headers, text: r.body.replace(/\r\n /g, '') };
};

describe('Kalender-Abo', () => {
  it('liefert Termine einer Datenbank als iCalendar', async () => {
    const db = await database('Klausuren');
    const other = await database('Andere');
    const a = await db.add('Mathe; Teil 1, 2', { start: `${day(3)}T08:00:00Z`, hasTime: true });
    await db.add('Fahrt', { start: day(5), end: day(7) });
    await db.add('Abgabe', { start: day(1) }, { [db.done]: true });
    await other.add('Nicht dabei', { start: day(1) });

    const f = await feed(owner, db.id);
    expect(f.url).toMatch(/^http:\/\/jotion\.test\/api\/calendar\/[\w-]{43}\.ics$/);
    const r = await fetchIcs(f.url);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('text/calendar; charset=utf-8');
    expect(r.headers['cache-control']).toContain('private');
    const compact = (n: number) => day(n).replace(/-/g, '');
    expect(r.text).toContain('X-WR-CALNAME:Klausuren');
    expect(r.text).toContain(`UID:${a.id}-${db.date}@jotion`);
    expect(r.text).toContain('SUMMARY:Mathe\\; Teil 1\\, 2');
    expect(r.text).toContain(`DTSTART:${compact(3)}T080000Z`);
    expect(r.text).toContain(`DTSTART;VALUE=DATE:${compact(5)}\r\nDTEND;VALUE=DATE:${compact(8)}`);
    expect(r.text).toContain('SUMMARY:✓ Abgabe');
    expect(r.text).toContain(`URL:http://jotion.test/w/${ws}/p/${a.id}`);
    expect(r.text).not.toContain('Nicht dabei');
    const parsed = parseIcs(r.text, {
      sourceKey: 't',
      timeZone: 'Europe/Berlin',
      now: Date.now(),
      options: {} as never,
    });
    expect(JSON.stringify(parsed)).toContain('Mathe; Teil 1, 2');

    // Unverändert: 304 ohne Inhalt, nach einer Änderung wieder voll
    const etag = String(r.headers.etag);
    const same = await fetchIcs(f.url, { 'if-none-match': `W/${etag}` });
    expect([same.status, same.text]).toEqual([304, '']);
    await db.add('Neu', { start: day(2) });
    const changed = await fetchIcs(f.url, { 'if-none-match': etag });
    expect(changed.status).toBe(200);
    expect(changed.text).toContain('SUMMARY:Neu');
  });

  it('sammelt alle sichtbaren Termine, folgt den Rechten und lässt sich widerrufen', async () => {
    const secret = await database('Privat');
    const team = await database('Team', 'TEAM');
    await secret.add('Geheim', { start: day(1) });
    await team.add('Für alle', { start: day(1) });

    const mine = await feed(owner);
    const theirs = await feed(member);
    const theirTeam = await feed(member, team.id);
    const own = (await fetchIcs(mine.url)).text;
    expect(own).toContain('Geheim');
    expect(own).toContain('Für alle');
    const seen = (await fetchIcs(theirs.url)).text;
    expect(seen).toContain('Für alle');
    expect(seen).not.toContain('Geheim');

    // Zugriff entzogen: sofort weg
    await owner.put(`/api/pages/${team.id}/permissions`, { userId: memberId, level: 'none' });
    expect((await fetchIcs(theirs.url)).text).not.toContain('Für alle');
    expect((await fetchIcs(theirTeam.url)).status).toBe(404);

    // Papierkorb: nicht auf einmal alle Termine
    const single = await feed(owner, secret.id);
    await owner.del(`/api/pages/${secret.id}`);
    expect((await fetchIcs(single.url)).status).toBe(404);

    // Widerruf, nur durch die Person selbst
    expect((await member.del(`/api/calendar-feeds/${mine.id}`)).status).toBe(404);
    expect((await fetchIcs(mine.url)).status).toBe(200);
    expect((await owner.del(`/api/calendar-feeds/${mine.id}`)).status).toBe(204);
    expect((await fetchIcs(mine.url)).status).toBe(404);

    // Nicht mehr Mitglied oder gesperrt
    await owner.del(`/api/workspaces/${ws}/members/${memberId}`);
    expect((await fetchIcs(theirs.url)).status).toBe(404);
    const again = await feed(owner);
    await prisma.user.update({ where: { id: ownerId }, data: { disabledAt: new Date() } });
    expect((await fetchIcs(again.url)).status).toBe(404);
  });

  it('Verwaltung: nur eigene, Adresse nur einmal und nur als Hash gespeichert', async () => {
    const secret = await database('Privat');
    const plain = (
      await owner.post(`/api/workspaces/${ws}/databases`, { scope: 'PRIVATE', title: 'Ohne Datum' })
    ).body;
    const f = await feed(owner, secret.id, 'Thunderbird');
    const list = (await owner.get(base())).body as CalendarFeedsDto;
    expect(list.feeds).toMatchObject([
      { id: f.id, name: 'Thunderbird', databaseId: secret.id, lastUsedAt: null },
    ]);
    expect(list.feeds[0]).not.toHaveProperty('url');
    expect(list.databases.map((d) => d.title)).toEqual(['Privat']);
    const token = /calendar\/(.+)\.ics/.exec(f.url)![1]!;
    expect(JSON.stringify(await prisma.calendarFeed.findMany())).not.toContain(token);
    await fetchIcs(f.url);
    expect(((await owner.get(base())).body as CalendarFeedsDto).feeds[0]!.lastUsedAt).toBeTruthy();

    const other = (await member.get(base())).body as CalendarFeedsDto;
    expect(other).toEqual({ feeds: [], databases: [] });
    expect((await member.post(base(), { name: 'x', databaseId: secret.id })).status).toBe(404);
    expect((await owner.post(base(), { name: 'x', databaseId: plain.id })).status).toBe(422);
    expect((await owner.post(base(), { name: '', databaseId: null })).status).toBe(422);
    expect((await owner.post(base(), { name: 'x' })).status).toBe(422);

    // API-Tokens dürfen keinen dauerhaften Zugang anlegen
    const api = (await owner.post('/api/me/tokens', { name: 'Skript', scope: 'write' })).body;
    const r = await app.inject({
      method: 'POST',
      url: base(),
      headers: { authorization: `Bearer ${api.token}` },
      payload: { name: 'x', databaseId: null },
    });
    expect(r.statusCode).toBe(403);
  });

  it('bremst Raten und zu häufige Abrufe, das Geheimnis steht nicht im Log', async () => {
    const f = await feed(owner);
    for (let i = 0; i < 60; i++) expect((await fetchIcs(f.url)).status).toBe(200);
    expect((await fetchIcs(f.url)).status).toBe(429);
    const wrong = `http://jotion.test/api/calendar/${'x'.repeat(43)}.ics`;
    for (let i = 0; i < 60; i++) expect((await fetchIcs(wrong)).status).toBe(404);
    expect((await fetchIcs(wrong)).status).toBe(429);
    expect(redactUrl('/api/calendar/geheim-123.ics?x=1')).toBe('/api/calendar/[redacted]?x=1');
    expect(redactUrl('/api/share/geheim/join')).toBe('/api/share/[redacted]/join');
    expect(redactUrl('/api/pages/1')).toBe('/api/pages/1');
  });

  it('Stundenplan: lesbare Fächer, Räume und Entfall, jede Stunde nur einmal', async () => {
    const untisDay = (n: number) => Number(day(n).replace(/-/g, ''));
    untis.subjects = [{ id: 1, name: 'Ma 11.1', longName: 'Mathematik 11.1' }];
    untis.periods = [1, 2].map((id) => ({
      id,
      date: untisDay(id),
      startTime: 800,
      endTime: 845,
      su: [{ id: 1, name: 'Ma 11.1' }],
      ro: [{ id: 5, name: 'R101' }],
      ...(id === 1 ? { code: 'cancelled' as const } : {}),
    }));
    untis.holidays = [
      { id: 1, name: 'Frei', longName: 'Brückentag', startDate: untisDay(4), endDate: untisDay(4) },
    ];
    const conn = (
      await owner.post(`/api/workspaces/${ws}/integrations`, {
        type: 'webuntis',
        name: 'Schule',
        config: {
          loginUrl: 'https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium',
          username: 'alex',
        },
        secrets: { password: 'geheim' },
      })
    ).body;
    const area = await owner.post(`/api/workspaces/${ws}/integrations/${conn.id}/school`, {});
    expect(area.status, JSON.stringify(area.body)).toBe(201);

    const all = (await fetchIcs((await feed(owner)).url)).text;
    expect(all.match(/SUMMARY:.*Mathematik\r/g)).toEqual([
      'SUMMARY:Entfällt: Mathematik\r',
      'SUMMARY:Mathematik\r',
    ]);
    expect(all).toContain('LOCATION:R101');
    expect(all).toContain('STATUS:CANCELLED');
    expect(all).toContain('Brückentag');
    const plan = (await fetchIcs((await feed(owner, area.body.databases.lessons)).url)).text;
    expect(plan.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    // Andere sehen die private Schule nicht
    expect((await fetchIcs((await feed(member)).url)).text).not.toContain('Mathematik');
  });
});
