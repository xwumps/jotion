import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import type { PrismaClient } from '@jotion/db';
import { pageDocName } from '@jotion/editor';
import { boardElements, putElements, readElement } from '@jotion/editor/board';
import type { BoardSummaryDto, PageDto } from '@jotion/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { DocStore } from '../src/collab/doc-store';
import {
  addMember,
  type Client,
  createTestApp,
  PUBLIC_URL,
  resetState,
  setupOwner,
} from './helpers';

/** Whiteboards: Seiten mit settings.board, Elemente im Yjs-Dokument der Seite */
let app: NestFastifyApplication;
let db: PrismaClient;
let port: number;
let owner: Client;
let ws: string;
const open: { destroy: () => void }[] = [];

beforeAll(async () => {
  ({ app, db, port } = await createTestApp({ listen: true }));
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  ({ client: owner, workspaceId: ws } = await setupOwner(app));
});
afterEach(() => {
  for (const o of open.splice(0)) o.destroy();
});

async function until(check: () => boolean | Promise<boolean>, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) throw new Error('Zeitüberschreitung');
    await new Promise((r) => setTimeout(r, 25));
  }
}

function connect(c: Client, pageId: string) {
  class CookieSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie: c.cookie ?? '', origin: PUBLIC_URL } });
    }
  }
  const doc = new Y.Doc();
  const state = { synced: false, denied: false };
  const socket = new HocuspocusProviderWebsocket({
    url: `ws://127.0.0.1:${port}/collab`,
    WebSocketPolyfill: CookieSocket,
    maxAttempts: 1,
  });
  const provider = new HocuspocusProvider({
    websocketProvider: socket,
    name: pageDocName(pageId),
    document: doc,
    token: 'cookie',
    onSynced: () => (state.synced = true),
    onAuthenticationFailed: () => (state.denied = true),
  });
  provider.attach();
  open.push(provider, socket);
  return { doc, state, provider };
}

const note = (id: string, text: string, props: Record<string, unknown> = {}) => ({
  id,
  type: 'note',
  w: 200,
  h: 200,
  text,
  ...props,
});
const add = (doc: Y.Doc, raw: Record<string, unknown>) =>
  putElements(doc, [readElement(String(raw.id), raw)!]);
const create = async (c: Client, body: object = {}): Promise<PageDto> => {
  const res = await c.post(`/api/workspaces/${ws}/boards`, body);
  expect(res.status).toBe(201);
  return res.body;
};
const list = async (c: Client): Promise<BoardSummaryDto[]> =>
  (await c.get(`/api/workspaces/${ws}/boards`)).body;
const texts = async (pageId: string) => {
  const doc = await app.get(DocStore).loadDoc(pageId);
  return boardElements(doc).map((e) => e.text);
};
const share = (id: string, userId: string, level: string) =>
  owner.put(`/api/pages/${id}/permissions`, { userId, level });

describe('Whiteboards', () => {
  it('legt ein Board mit Vorlage an; Unbrauchbares fällt weg', async () => {
    const page = await create(owner, {
      title: 'Mindmap',
      elements: [
        note('a', 'Thema'),
        { id: 'b', type: 'pen', pts: Array.from({ length: 900 }, (_, i) => i) },
        { id: 'c', type: 'image', src: 'https://example.com/x.png' },
        { id: 'd', type: 'unbekannt' },
      ],
    });
    expect(page).toMatchObject({ title: 'Mindmap', scope: 'PRIVATE', settings: { board: true } });
    const [board] = await list(owner);
    expect(board).toMatchObject({ pageId: page.id, title: 'Mindmap', private: true, count: 2 });
    const pen = (board!.preview as { type: string; pts?: number[] }[]).find(
      (e) => e.type === 'pen',
    );
    expect(pen!.pts!.length).toBeLessThanOrEqual(123);
    expect(pen!.pts!.slice(-3)).toEqual([897, 898, 899]);
  });

  it('nur der Server macht eine Seite zum Board, normale Seiten fehlen in der Liste', async () => {
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Text' })).body;
    expect((await owner.patch(`/api/pages/${page.id}`, { settings: { board: true } })).status).toBe(
      422,
    );
    expect(await list(owner)).toEqual([]);
    const board = await create(owner);
    // Andere Einstellungen lassen das Board ein Board
    const res = await owner.patch(`/api/pages/${board.id}`, { settings: { locked: true } });
    expect(res.body.settings).toEqual({ board: true, locked: true });
  });

  it('speichert Gezeichnetes, zeigt es anderen live und findet Zettel in der Suche', async () => {
    const page = await create(owner, { title: 'Plan' });
    const a = connect(owner, page.id);
    const b = connect(owner, page.id);
    await until(() => a.state.synced && b.state.synced);
    add(a.doc, note('n1', 'Photosynthese erklären'));
    await until(() => boardElements(b.doc).length === 1);
    await until(() => !a.provider.hasUnsyncedChanges);
    expect(await texts(page.id)).toEqual(['Photosynthese erklären']);
    await until(async () => (await db.block.count({ where: { pageId: page.id } })) === 1);
    const found = (await owner.get(`/api/workspaces/${ws}/search/content?q=photosynthese`)).body;
    expect(found[0]).toMatchObject({ id: page.id, blockId: 'n1' });
  });

  it('Rechte wie bei Seiten: fremd 404, ansehen schreibgeschützt', async () => {
    const page = await create(owner, { title: 'Geheim', elements: [note('a', 'Nur für mich')] });
    const { client: other, userId } = await addMember(app, owner, ws, 'alex@test.local');
    expect(await list(other)).toEqual([]);
    expect((await other.get(`/api/pages/${page.id}`)).status).toBe(404);
    const denied = connect(other, page.id);
    await until(() => denied.state.denied);

    expect((await share(page.id, userId, 'view')).status).toBeLessThan(300);
    expect((await list(other)).map((b) => b.title)).toEqual(['Geheim']);
    const viewer = connect(other, page.id);
    await until(() => viewer.state.synced);
    expect(boardElements(viewer.doc)).toHaveLength(1);
    add(viewer.doc, note('x', 'geschmuggelt'));
    await new Promise((r) => setTimeout(r, 400));
    expect(await texts(page.id)).toEqual(['Nur für mich']);

    const stranger = await other.post(`/api/workspaces/${ws}/boards`, { parentId: page.id });
    expect(stranger.status).toBe(403);
  });

  it('Schreiben als Markdown wird abgelehnt, das Board bleibt unverändert', async () => {
    const page = await create(owner, { elements: [note('a', 'Bleibt')] });
    const res = await owner.post(`/api/pages/${page.id}/markdown`, { markdown: 'Text' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Whiteboard');
    expect(await texts(page.id)).toEqual(['Bleibt']);
  });

  it('Duplizieren, Versionen, Export und Markdown verlieren nichts', async () => {
    const target = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Quelle' })).body;
    const page = await create(owner, {
      title: 'Board',
      elements: [
        note('a', 'Erster Stand'),
        { id: 'k', type: 'page', x: 400, w: 200, h: 60, pageId: target.id },
      ],
    });
    const backlinks = (await owner.get(`/api/pages/${target.id}/backlinks`)).body;
    expect(JSON.stringify(backlinks)).toContain(page.id);

    const copy = (await owner.post(`/api/pages/${page.id}/duplicate`)).body;
    expect((await texts(copy.id)).sort()).toEqual(['', 'Erster Stand']);
    expect((await list(owner)).map((b) => b.pageId)).toContain(copy.id);

    const md = await owner.get(`/api/pages/${page.id}/markdown`);
    expect(JSON.stringify(md.body)).toContain('Erster Stand');
    expect(JSON.stringify(md.body)).toContain('Quelle');

    const a = connect(owner, page.id);
    await until(() => a.state.synced);
    add(a.doc, note('b', 'Gezeichnet'));
    await until(async () => (await db.pageSnapshot.count({ where: { pageId: page.id } })) > 0);
    const [version] = (await owner.get(`/api/pages/${page.id}/history`)).body;
    const detail = (await owner.get(`/api/pages/${page.id}/history/${version.id}`)).body;
    expect(detail.board).toHaveLength(3);
    add(a.doc, note('a', 'Zweiter Stand'));
    add(a.doc, note('c', 'Neu dazu'));
    await until(() => !a.provider.hasUnsyncedChanges);
    const restored = await owner.post(`/api/pages/${page.id}/history/${version.id}/restore`);
    expect(restored.status).toBeLessThan(300);
    await until(() => boardElements(a.doc).length === 3);
    expect(boardElements(a.doc).map((e) => e.text)).toContain('Erster Stand');
  });
});
