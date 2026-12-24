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
