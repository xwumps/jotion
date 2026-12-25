import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type {
  LibraryDto,
  LibraryItemDetailDto,
  LibraryItemDto,
  LibrarySavedDto,
} from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Bibliothek: speichern, Fortschritt, Lesemodus, Markierungen, Seite daraus; immer persönlich */
const TEXT =
  'Moore speichern mehr Kohlenstoff als alle Wälder der Erde zusammen, obwohl sie nur drei Prozent der Fläche bedecken.';
const article = (first = TEXT) => `<html><head><title>Moore &amp; Klima</title>
  <meta property="og:site_name" content="Beispiel"><meta property="og:image" content="/moor.jpg">
  <meta name="author" content="Alex"></head><body><article><p>${first}</p>
  <script>alert(1)</script><p>Zweiter Absatz: ${TEXT}</p><p>Dritter Absatz: ${TEXT}</p></article></body></html>`;

let app: NestFastifyApplication;
let owner: Client;
let other: Client;
let ws: string;
let site: Server;
let base: string;
let html = article();

beforeAll(async () => {
  site = createServer((req, res) => {
    if (req.url === '/intern') return res.writeHead(302, { location: 'http://10.0.0.1/' }).end();
    if (req.url === '/weg') return res.writeHead(500).end();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  process.env.JOTION_SSRF_ALLOWLIST = '127.0.0.1';
  ({ app } = await createTestApp());
});
afterAll(async () => {
  delete process.env.JOTION_SSRF_ALLOWLIST;
  await app?.close();
  site?.closeAllConnections();
  await new Promise((r) => site?.close(r));
});
beforeEach(async () => {
  html = article();
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const lib = async (c = owner) => (await c.get(`/api/workspaces/${ws}/library`)).body as LibraryDto;
const save = async (body: object, c = owner) => {
  const res = await c.post(`/api/workspaces/${ws}/library`, body);
  expect(res.status).toBe(201);
  return res.body as LibrarySavedDto;
};
const patch = async (id: string, body: object) => {
  const res = await owner.patch(`/api/library/${id}`, body);
  expect(res.status).toBe(200);
  return res.body as LibraryItemDto;
};
const detail = async (id: string) =>
  (await owner.get(`/api/library/${id}`)).body as LibraryItemDetailDto;

describe('Speichern', () => {
  it('Link mit Vorschau und Artikel, derselbe Link nur einmal', async () => {
    const item = await save({
      kind: 'link',
      url: `${base}/a?utm_source=x&id=1#teil`,
      tags: ['#Klima', 'klima'],
    });
    expect(item).toMatchObject({
      url: `${base}/a?id=1`,
      title: 'Moore & Klima',
      author: 'Alex',
      image: `${base}/moor.jpg`,
      siteName: 'Beispiel',
      status: 'later',
      minutes: 1,
      tags: ['Klima'],
      existing: false,
    });
    const again = await save({ kind: 'link', url: `${base}/a?id=1` });
    expect(again).toMatchObject({ id: item.id, existing: true });
    const full = await detail(item.id);
    expect(full.article).toHaveLength(3);
    expect(JSON.stringify(full.article)).not.toContain('alert');
    expect((await lib()).items).toHaveLength(1);
  });

  it('nicht erreichbare Seite trotzdem, Artikel später holen', async () => {
    const item = await save({ kind: 'link', url: `${base}/weg` });
    expect(item).toMatchObject({ title: '127.0.0.1/weg', minutes: null });
    expect((await owner.post(`/api/library/${item.id}/fetch`)).status).toBe(400);
  });

  it('interne Ziele, fremde Protokolle und Weiterleitungen dorthin sind gesperrt', async () => {
    for (const url of [
      'http://10.0.0.5/',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
      `${base}/intern`,
      'file:///etc/passwd',
      'javascript:alert(1)',
      'http://nutzer:pw@example.com/',
    ])
      expect(
        (await owner.post(`/api/workspaces/${ws}/library`, { kind: 'link', url })).status,
        url,
      ).toBe(400);
    expect((await lib()).items).toEqual([]);
  });

  it('Bücher und Filme von Hand; Eingaben werden geprüft', async () => {
    const book = await save({ kind: 'book', title: 'Momo', author: 'Michael Ende', total: 300 });
    expect(book).toMatchObject({ kind: 'book', total: 300, progress: 0, url: null });
    // Filme haben weder Seiten noch Folgen
    expect(await save({ kind: 'movie', title: 'Film', total: 3 })).toMatchObject({ total: null });
    for (const body of [
      { kind: 'book', title: ' ' },
      { kind: 'spiel', title: 'x' },
      { kind: 'book', title: 'x', image: 'javascript:alert(1)' },
      { kind: 'book', title: 'x', total: 0 },
      { kind: 'link' },
    ])
      expect((await owner.post(`/api/workspaces/${ws}/library`, body)).status).toBe(422);
    for (const body of [{ rating: 6 }, { progress: -1 }, { fremd: 1 }, { kind: 'link' }])
      expect((await owner.patch(`/api/library/${book.id}`, body)).status).toBe(422);
  });
});

describe('Fortschritt', () => {
  it('Status folgt dem Fortschritt, Abschluss mit Datum, noch einmal von vorn', async () => {
    const { id } = await save({ kind: 'book', title: 'Momo', total: 300 });
    expect(await patch(id, { progress: 120 })).toMatchObject({ status: 'active', progress: 120 });
    expect(await patch(id, { progress: 999, finishedOn: '2026-05-04' })).toMatchObject({
      status: 'done',
      progress: 300,
      finishedOn: '2026-05-04',
    });
    expect(await patch(id, { rating: 5, favorite: true })).toMatchObject({
      finishedOn: '2026-05-04',
      rating: 5,
      favorite: true,
    });
    expect(await patch(id, { status: 'active' })).toMatchObject({ progress: 0, finishedOn: null });
    expect((await patch(id, { status: 'done' })).finishedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect((await owner.get(`/api/workspaces/${ws}/library/summary`)).body).toEqual({
      active: 0,
      later: 0,
      done: 1,
    });
  });

  it('Jahresziel setzen, ändern, entfernen', async () => {
    const goal = (body: object) => owner.put(`/api/workspaces/${ws}/library/goal`, body);
    expect((await goal({ year: 2026, target: 12 })).status).toBe(204);
    await goal({ year: 2026, target: 20 });
    expect((await lib()).goals).toEqual([{ year: 2026, target: 20 }]);
    expect((await lib(other)).goals).toEqual([]);
    await goal({ year: 2026, target: null });
    expect((await lib()).goals).toEqual([]);
    expect((await goal({ year: 2026, target: 0 })).status).toBe(422);
  });
});

describe('Markierungen und Seite', () => {
  it('markieren, zusammenlegen, nach neuem Abruf wiederfinden, löschen', async () => {
    const { id } = await save({ kind: 'link', url: `${base}/a` });
    const mark = (body: object) => owner.post(`/api/library/${id}/highlights`, body);
    expect((await mark({ block: 0, start: 0, end: 5 })).body).toMatchObject({ text: 'Moore' });
    const both = (await mark({ block: 0, start: 3, end: 15 })).body;
    expect(both).toMatchObject({ start: 0, end: 15, text: 'Moore speichern' });
    const second = (await mark({ block: 1, start: 0, end: 15 })).body;
    await mark({ text: 'Eigenes Zitat' });
    expect((await mark({ block: 0, start: 0, end: 9999 })).status).toBe(422);
    expect((await mark({ block: 99, start: 0, end: 1 })).status).toBe(422);
    expect((await detail(id)).highlights).toHaveLength(3);

    html = article(`Neu davor. ${TEXT}`).replace('Zweiter Absatz', 'Anders');
    const fresh = (await owner.post(`/api/library/${id}/fetch`)).body as LibraryItemDetailDto;
    expect(fresh.highlights).toMatchObject([
      { block: 0, start: 11, end: 26, text: 'Moore speichern' },
      { block: null, text: 'Zweiter Absatz:' },
      { block: null, text: 'Eigenes Zitat' },
    ]);
    expect((await owner.del(`/api/library/${id}/highlights/${second.id}`)).status).toBe(204);
    expect((await owner.del(`/api/library/${id}/highlights/${second.id}`)).status).toBe(404);
    expect((await owner.get(`/api/workspaces/${ws}/library/highlights`)).body).toHaveLength(2);
  });

  it('macht genau eine private Seite mit Link, Notiz und Markierungen', async () => {
    const { id } = await save({ kind: 'link', url: `${base}/a` });
    await owner.post(`/api/library/${id}/highlights`, { block: 0, start: 0, end: 15 });
    await patch(id, { note: 'Für das Referat\nZweite Zeile', rating: 4 });
    const { pageId } = (await owner.post(`/api/library/${id}/page`)).body;
    expect((await owner.post(`/api/library/${id}/page`)).body.pageId).toBe(pageId);
    const md = (await owner.get(`/api/pages/${pageId}/markdown`)).body;
    expect(md.title).toBe('Moore & Klima');
    for (const part of [`${base}/a`, 'Für das Referat', '> Moore speichern', '★★★★'])
      expect(md.markdown).toContain(part);
    expect((await other.get(`/api/pages/${pageId}`)).status).toBe(404);
    // Im Papierkorb: der Eintrag zeigt nicht mehr darauf
    await owner.del(`/api/pages/${pageId}`);
    expect((await detail(id)).pageId).toBeNull();
  });
});

describe('Zugriff', () => {
  it('andere Mitglieder bekommen 404, auch der Owner', async () => {
    const { id } = await save({ kind: 'link', url: `${base}/a` }, other);
    const mark = (await other.post(`/api/library/${id}/highlights`, { text: 'Geheim' })).body;
    expect((await lib()).items).toEqual([]);
    expect((await owner.get(`/api/workspaces/${ws}/library/highlights`)).body).toEqual([]);
    for (const res of [
      await owner.get(`/api/library/${id}`),
      await owner.patch(`/api/library/${id}`, { rating: 1 }),
      await owner.del(`/api/library/${id}`),
      await owner.post(`/api/library/${id}/fetch`),
      await owner.post(`/api/library/${id}/page`),
      await owner.post(`/api/library/${id}/highlights`, { text: 'x' }),
      await owner.del(`/api/library/${id}/highlights/${mark.id}`),
    ])
      expect(res.status).toBe(404);
    // Derselbe Link darf bei jedem einmal liegen
    expect((await save({ kind: 'link', url: `${base}/a` })).existing).toBe(false);
  });

  it('Gäste sind gesperrt, fremde Workspaces nicht zu finden', async () => {
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Offen' })).body;
    const link = (await owner.post(`/api/pages/${page.id}/share-links`, { level: 'edit' })).body;
    const guest = new Client(app);
    await guest.post(`/api/share/${link.url.split('/share/')[1]}/join`, { name: 'Gast' });
    expect((await guest.get(`/api/workspaces/${ws}/library`)).status).toBe(404);
    const { id } = await save({ kind: 'book', title: 'Momo' });
    expect((await guest.get(`/api/library/${id}`)).status).toBe(404);
    const none = '00000000-0000-4000-8000-000000000000';
    expect((await owner.get(`/api/workspaces/${none}/library`)).status).toBe(404);
    expect((await new Client(app).get(`/api/library/${id}`)).status).toBe(401);
  });
});
