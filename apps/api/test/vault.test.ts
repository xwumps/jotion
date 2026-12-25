import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { appendPmContent, type PmNode } from '@jotion/editor/projection';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DocStore } from '../src/collab/doc-store';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Jotion als Vault: Verweise, Graph, Tagesnotizen, Tags (jeweils mit Rechten). */
let app: NestFastifyApplication;
let owner: Client;
let member: Client;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  ({ client: owner, workspaceId: ws } = await setupOwner(app));
  ({ client: member } = await addMember(app, owner, ws, 'mia@test.local'));
});

async function newPage(c: Client, body: Record<string, unknown>) {
  const res = await c.post(`/api/workspaces/${ws}/pages`, { insertBlock: false, ...body });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

/** Speichert Inhalt wie der Collab-Server (Zustand und Projektion). */
async function write(pageId: string, nodes: PmNode[]) {
  const doc = new Y.Doc();
  appendPmContent(doc, nodes, () => randomUUID());
  await app.get(DocStore).compact(pageId, doc, null);
}
const text = (t: string): PmNode => ({ type: 'text', text: t });
const p = (...content: PmNode[]): PmNode => ({ type: 'paragraph', content });
const mention = (targetId: string): PmNode => ({
  type: 'mention',
  attrs: { kind: 'page', targetId },
});

describe('Verweise', () => {
  it('Textstellen der Rückverweise, Titel anderer nur mit Zugriff', async () => {
    const target = await newPage(owner, { scope: 'TEAM', title: 'Photosynthese' });
    const secret = await newPage(owner, { scope: 'PRIVATE', title: 'Streng geheim' });
    const a = await newPage(owner, { scope: 'TEAM', title: 'Bio' });
    const priv = await newPage(owner, { scope: 'PRIVATE', title: 'Tagebuch' });
    await write(a, [
      p(text('Morgen lernen: '), mention(target), text(' und '), mention(secret)),
      p(mention(target)),
      p({
        type: 'text',
        text: 'ein Link',
        marks: [{ type: 'link', attrs: { href: `/w/${ws}/p/${target}#abc` } }],
      }),
    ]);
    await write(priv, [p(text('Heute '), mention(target))]);

    const mine = (await owner.get(`/api/pages/${target}/backlinks/context`)).body;
    expect(Object.keys(mine).sort()).toEqual([a, priv].sort());
    // Der Absatz nur aus dem Verweis fehlt, der Textlink zählt
    expect(mine[a].map((s: { text: string }) => s.text)).toEqual([
      'Morgen lernen: Photosynthese und Streng geheim',
      'ein Link',
    ]);
    expect(mine[a][0].highlights).toEqual([[15, 28]]);

    const theirs = await member.get(`/api/pages/${target}/backlinks/context`);
    expect(Object.keys(theirs.body)).toEqual([a]);
    expect(theirs.body[a][0].text).toBe('Morgen lernen: Photosynthese und …');
    expect((await member.get(`/api/pages/${secret}/backlinks/context`)).status).toBe(404);
  });

  it('Erwähnungen ohne Link: ganzes Wort, ohne verlinkte, fremde und Code', async () => {
    const target = await newPage(owner, { scope: 'TEAM', title: 'Öl (roh)' });
    const hit = await newPage(owner, { scope: 'TEAM', title: 'Treffer' });
    const part = await newPage(owner, { scope: 'TEAM', title: 'Teilwort' });
    const linked = await newPage(owner, { scope: 'TEAM', title: 'Verlinkt' });
    const code = await newPage(owner, { scope: 'TEAM', title: 'Code' });
    const priv = await newPage(owner, { scope: 'PRIVATE', title: 'Privat' });
    await write(hit, [p(text('Preis für ÖL (ROH), Stand heute'))]);
    await write(part, [p(text('Rapsöl (roh)es'))]);
    await write(linked, [p(text('Öl (roh) '), mention(target))]);
    await write(code, [{ type: 'codeBlock', content: [text('Öl (roh)')] }]);
    await write(priv, [p(text('Öl (roh) privat'))]);

    const mine = await owner.get(`/api/pages/${target}/unlinked-mentions`);
    expect(mine.status).toBe(200);
    expect(mine.body.map((m: { id: string }) => m.id).sort()).toEqual([hit, priv].sort());
    const m = mine.body.find((x: { id: string }) => x.id === hit);
    expect(m.text.slice(...m.highlights[0])).toBe('ÖL (ROH)');
    const theirs = await member.get(`/api/pages/${target}/unlinked-mentions`);
    expect(theirs.body.map((x: { id: string }) => x.id)).toEqual([hit]);
    expect((await member.get(`/api/pages/${priv}/unlinked-mentions`)).status).toBe(404);
  });
});

describe('Graph', () => {
  interface G {
    nodes: { id: string; title: string; kind: string; parent: number | null }[];
    links: [number, number][];
    total: number;
  }
  const graph = async (c: Client, query = '') =>
    (await c.get(`/api/workspaces/${ws}/graph${query}`)).body as G;
  const titles = (g: G) => g.nodes.map((n) => n.title).sort();
  const pairs = (g: G) =>
    g.links
      .map((l) =>
        l
          .map((i) => g.nodes[i]!.title)
          .sort()
          .join(' - '),
      )
      .sort();

  it('Seiten, Verweise und Hierarchie, nur Sichtbares', async () => {
    const a = await newPage(owner, { scope: 'TEAM', title: 'A' });
    const b = await newPage(owner, { parentId: a, title: 'B' });
    const c = await newPage(owner, { scope: 'PRIVATE', title: 'C' });
    const gone = await newPage(owner, { scope: 'TEAM', title: 'Weg' });
    await write(a, [{ type: 'subpage', attrs: { pageId: b } }, p(mention(c)), p(mention(gone))]);
    await write(c, [p(mention(a))]);
    await owner.del(`/api/pages/${gone}`);

    const mine = await graph(owner);
    expect(titles(mine)).toEqual(['A', 'B', 'C']);
    // Hin und zurück zählt einmal, der Unterseiten-Block ist Hierarchie
    expect(pairs(mine)).toEqual(['A - C']);
    const nb = mine.nodes.find((n) => n.id === b)!;
    expect(mine.nodes[nb.parent!]!.id).toBe(a);
    const theirs = await graph(member);
    expect(titles(theirs)).toEqual(['A', 'B']);
    expect(theirs.links).toEqual([]);

    expect(titles(await graph(owner, `?page=${c}`))).toEqual(['A', 'C']);
    expect(titles(await graph(owner, `?page=${c}&depth=2`))).toEqual(['A', 'C']);
    expect(titles(await graph(owner, `?page=${c}&depth=2&tree=true`))).toEqual(['A', 'B', 'C']);
    expect((await member.get(`/api/workspaces/${ws}/graph?page=${c}`)).status).toBe(404);
    expect((await owner.get(`/api/workspaces/${ws}/graph?depth=9`)).status).toBe(422);
  });

  it('Datenbankzeilen nur auf Wunsch, mit Relationen', async () => {
    const mk = async (title: string) =>
      (await owner.post(`/api/workspaces/${ws}/databases`, { title, scope: 'TEAM' })).body.id;
    const [books, authors] = [await mk('Bücher'), await mk('Autoren')];
    const rel = await owner.post(`/api/databases/${books}/properties`, {
      name: 'Autor',
      type: 'relation',
      config: { targetDatabaseId: authors, twoWay: false, limit: 'many' },
    });
    expect(rel.status).toBe(201);
    const author = (await owner.post(`/api/databases/${authors}/rows`, { title: 'Kafka' })).body;
    const book = await owner.post(`/api/databases/${books}/rows`, {
      title: 'Prozess',
      values: { [rel.body.id]: [author.id] },
    });
    expect(book.status).toBe(201);
    expect(titles(await graph(owner))).toEqual(['Autoren', 'Bücher']);
    const g = await graph(owner, '?rows=true');
    expect(titles(g)).toEqual(['Autoren', 'Bücher', 'Kafka', 'Prozess']);
    expect(pairs(g)).toEqual(['Kafka - Prozess']);
  });

  it('nur für Mitglieder', async () => {
    const other = await owner.post('/api/workspaces', { name: 'Anderer' });
    expect((await member.get(`/api/workspaces/${other.body.id}/graph`)).status).toBe(404);
  });
});

describe('Tagesnotizen', () => {
  const open = async (c: Client, day: string) => {
    const res = await c.post(`/api/workspaces/${ws}/journal/${day}`);
    expect(res.status).toBe(200);
    return res.body as { pageId: string; created: boolean };
  };
  const overview = async (c: Client, month: string) =>
    (await c.get(`/api/workspaces/${ws}/journal?month=${month}`)).body;
  const page = async (c: Client, id: string) => (await c.get(`/api/pages/${id}`)).body;

  it('legt je Tag genau eine private Notiz an, auch bei gleichzeitigen Klicks', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => open(owner, '2026-12-24')));
    expect(new Set(all.map((r) => r.pageId)).size).toBe(1);
    expect(all.filter((r) => r.created)).toHaveLength(1);
    const id = all[0]!.pageId;
    const note = await page(owner, id);
    expect(note.title).toBe('Donnerstag, 24. Dezember 2026');
    expect(note.scope).toBe('PRIVATE');
    expect(note.breadcrumbs.map((b: { title: string }) => b.title)).toEqual(['Tagesnotizen']);
    expect(note.journal).toEqual({ date: '2026-12-24', prev: null, next: null });
    // Umbenannt bleibt sie die Notiz dieses Tages
    await owner.patch(`/api/pages/${id}`, { title: 'Heiligabend' });
    expect(await open(owner, '2026-12-24')).toEqual({ pageId: id, created: false });
    const side = (await owner.get(`/api/workspaces/${ws}/sidebar`)).body;
    expect(side.private.map((n: { title: string }) => n.title)).toEqual(['Tagesnotizen']);

    // Andere haben ihre eigenen und sehen fremde nicht
    const theirs = await open(member, '2026-12-24');
    expect(theirs.pageId).not.toBe(id);
    expect((await member.get(`/api/pages/${id}`)).status).toBe(404);
    expect((await overview(member, '2026-12')).recent).toHaveLength(1);
  });

  it('Nachbarn, Reihenfolge, Kalender und Papierkorb', async () => {
    const b = await open(owner, '2026-12-10');
    const c = await open(owner, '2026-12-31');
    const a = await open(owner, '2026-11-30');
    await write(b.pageId, [p(text('Viel gelernt')), p(text('und gelacht'))]);
    expect((await page(owner, b.pageId)).journal).toEqual({
      date: '2026-12-10',
      prev: { date: '2026-11-30', pageId: a.pageId },
      next: { date: '2026-12-31', pageId: c.pageId },
    });
    const root = (await page(owner, b.pageId)).parentId;
    const kids = (await owner.get(`/api/pages/${root}/children`)).body;
    expect(kids.map((n: { id: string }) => n.id)).toEqual([c.pageId, b.pageId, a.pageId]);

    const dec = await overview(owner, '2026-12');
    expect(dec.days).toEqual(['2026-11-30', '2026-12-10', '2026-12-31']);
    expect(dec.recent.map((r: { date: string }) => r.date)).toEqual([
      '2026-12-31',
      '2026-12-10',
      '2026-11-30',
    ]);
    expect(dec.recent[1].excerpt).toBe('Viel gelernt · und gelacht');

    await owner.del(`/api/pages/${b.pageId}`);
    expect((await overview(owner, '2026-12')).days).toEqual(['2026-11-30', '2026-12-31']);
    const again = await open(owner, '2026-12-10');
    expect(again.created).toBe(true);
    expect(again.pageId).not.toBe(b.pageId);
    // Sammelseite gelöscht: die nächste Notiz bekommt eine neue
    await owner.del(`/api/pages/${root}`);
    const fresh = await open(owner, '2026-12-11');
    expect((await page(owner, fresh.pageId)).parentId).not.toBe(root);
  });

  it('Vorlage je Nutzer mit Datum im Text, nur lesbare Seiten', async () => {
    const tpl = await newPage(owner, { scope: 'PRIVATE', title: 'Tagesvorlage' });
    await write(tpl, [p(text('Plan für @heute'))]);
    const url = `/api/workspaces/${ws}/journal`;
    expect((await member.patch(url, { templatePageId: tpl })).status).toBe(404);
    expect((await owner.patch(url, { templatePageId: tpl })).status).toBe(204);
    expect((await overview(owner, '2026-12')).template.title).toBe('Tagesvorlage');
    const { pageId } = await open(owner, '2026-12-24');
    const content = JSON.stringify((await owner.get(`/api/pages/${pageId}/content`)).body);
    expect(content).toContain('Plan für 24.12.2026');
    expect((await page(owner, pageId)).title).toBe('Donnerstag, 24. Dezember 2026');
    // Gelöschte Vorlage: leere Notiz statt Fehler
    await owner.del(`/api/pages/${tpl}`);
    expect((await open(owner, '2026-12-25')).created).toBe(true);
    expect((await overview(owner, '2026-12')).template).toBeNull();
  });

  it('prüft Datum und Mitgliedschaft', async () => {
    for (const bad of ['2026-02-30', 'heute', '2026-1-1'])
      expect((await owner.post(`/api/workspaces/${ws}/journal/${bad}`)).status, bad).toBe(422);
    const other = await owner.post('/api/workspaces', { name: 'Anderer' });
    const url = `/api/workspaces/${other.body.id}/journal`;
    expect((await member.post(`${url}/2026-12-24`)).status).toBe(404);
    expect((await member.get(`${url}?month=2026-12`)).status).toBe(404);
  });
});

describe('Tags', () => {
  const list = async (c: Client) => (await c.get(`/api/workspaces/${ws}/tags`)).body;
  const pagesOf = async (c: Client, tag: string) =>
    (await c.get(`/api/workspaces/${ws}/tags/pages?tag=${encodeURIComponent(tag)}`)).body;

  it('Liste mit Ebenen und Anzahl, Seiten je Tag, nur Sichtbares', async () => {
    const a = await newPage(owner, { title: 'Hausaufgaben' });
    const b = await newPage(owner, { title: 'Formeln' });
    const secret = await newPage(member, { title: 'Geheim', scope: 'PRIVATE' });
    await write(a, [p(text('Heute #Schule/Mathe und #schule/bio machen, Farbe #fff'))]);
    await write(b, [p(text('Nichts')), p(text('Zu #schule/mathe lernen'))]);
    await write(secret, [p(text('#schule #privat'))]);

    expect(await list(owner)).toEqual([
      { tag: 'schule', label: expect.stringMatching(/^schule$/i), count: 2 },
      { tag: 'schule/bio', label: 'schule/bio', count: 1 },
      { tag: 'schule/mathe', label: expect.stringMatching(/^schule\/mathe$/i), count: 2 },
    ]);
    expect((await list(member)).map((t: { tag: string }) => t.tag)).toContain('privat');

    const hits = await pagesOf(owner, 'schule');
    expect(hits.map((h: { title: string }) => h.title).sort()).toEqual(['Formeln', 'Hausaufgaben']);
    const [math] = (await pagesOf(owner, '#Schule/Mathe')).filter(
      (h: { id: string }) => h.id === b,
    );
    const [from, to] = math.highlights[0];
    expect(math.snippet.slice(from, to)).toBe('#schule/mathe');
    // "schul" ist kein übergeordneter Tag, Platzhalter zählen als Text
    expect(await pagesOf(owner, 'schul')).toEqual([]);
    expect(await pagesOf(owner, '%')).toEqual([]);

    // Gelöschte Seite und entfernter Tag verschwinden
    await owner.del(`/api/pages/${b}`);
    await write(a, [p(text('ohne'))]);
    expect(await pagesOf(owner, 'schule/mathe')).toEqual([]);
  });

  it('nur für Mitglieder, mit Prüfung der Eingabe', async () => {
    const other = await owner.post('/api/workspaces', { name: 'Anderer' });
    expect((await member.get(`/api/workspaces/${other.body.id}/tags`)).status).toBe(404);
    expect((await owner.get(`/api/workspaces/${ws}/tags/pages?tag=`)).status).toBe(422);
  });
});
