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
