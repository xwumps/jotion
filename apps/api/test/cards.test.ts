import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import type { CardSessionDto, CardOverviewDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CollabService } from '../src/collab/collab.service';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Karteikarten: Seiten als Stapel, Wiederholung in wachsenden Abständen, eigener Stand je Nutzer. */
let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
let ownerId: string;
let ws: string;

const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  ownerId = o.userId;
});

async function deck(title: string, scope: 'TEAM' | 'PRIVATE' = 'TEAM', asDeck = true) {
  const id = (await owner.post(`/api/workspaces/${ws}/pages`, { title, scope })).body.id as string;
  if (asDeck) await owner.patch(`/api/pages/${id}`, { settings: { deck: true } });
  return id;
}
const add = (c: Client, id: string, cards: unknown[], lines?: boolean) =>
  c.post(`/api/pages/${id}/cards`, { cards, ...(lines ? { lines } : {}) });
const session = async (c: Client, query = ''): Promise<CardSessionDto> =>
  (await c.get(`/api/workspaces/${ws}/cards/session${query}`)).body;
const overview = async (c: Client): Promise<CardOverviewDto> =>
  (await c.get(`/api/workspaces/${ws}/cards`)).body;
const review = (
  c: Client,
  card: { pageId: string; blockId: string; reverse: boolean },
  rating: number,
) =>
  c.post('/api/cards/review', {
    pageId: card.pageId,
    blockId: card.blockId,
    reverse: card.reverse,
    rating,
  });
const plain = (nodes: unknown): string =>
  JSON.stringify(nodes)
    .match(/"text":"([^"]*)"/g)!
    .map((m) => m.slice(8, -1))
    .join('|');

describe('Karteikarten', () => {
  it('trägt Karten ein und liefert sie als Sitzung', async () => {
    const id = await deck('Biologie');
    const res = await add(owner, id, [
      { front: 'Was ist DNA?', back: 'Erbgut\nDoppelhelix' },
      { front: 'cell', back: 'Zelle', reverse: true },
    ]);
    expect(res.status).toBe(201);
    expect((await add(owner, id, [{ front: 'a', back: 'b' }], true)).body).toEqual({ added: 1 });
    const s = await session(owner, `?deck=${id}`);
    expect(s.cards.map((c) => [plain(c.front), plain(c.back), c.reverse])).toEqual([
      ['Was ist DNA?', 'Erbgut|Doppelhelix', false],
      ['cell', 'Zelle', false],
      ['a', 'b', false],
      ['Zelle', 'cell', true],
    ]);
    // Abstände wachsen mit der Bewertung
    const [again, hard, good, easy] = s.cards[0]!.next;
    expect(again).toBeLessThan(hard);
    expect(hard).toBeLessThan(good);
    expect(good).toBeLessThan(easy);
    const o = await overview(owner);
    expect(o.decks).toMatchObject([{ pageId: id, total: 4, due: 0, fresh: 4, canEdit: true }]);
    // Als normaler Seiteninhalt gespeichert, auch in der Suche
    const content = JSON.stringify((await owner.get(`/api/pages/${id}/content`)).body.doc);
    expect(content).toContain('a :: b');
    expect(await db.block.count({ where: { pageId: id, type: 'details' } })).toBe(1);
  });

  it('plant Wiederholungen: Nochmal kommt heute, Leicht erst in Tagen', async () => {
    const id = await deck('Vokabeln');
    await add(owner, id, [
      { front: 'eins', back: 'one' },
      { front: 'zwei', back: 'two' },
    ]);
    const [a, b] = (await session(owner)).cards;
    const r1 = await review(owner, a!, 1);
    expect(r1.status).toBe(201);
    expect(r1.body.again).toBe(true);
    const r2 = await review(owner, b!, 4);
    expect(r2.body.again).toBe(false);
    expect((await session(owner)).cards.map((c) => c.blockId)).toEqual([a!.blockId]);
    // Nach Ablauf des Abstands wieder fällig, der nächste Abstand ist länger
    const where = { userId: ownerId, blockId: b!.blockId };
    const state = await db.cardState.findFirstOrThrow({ where });
    const first = state.due.getTime() - state.lastReview.getTime();
    expect(first).toBeGreaterThan(DAY);
    await db.cardState.updateMany({
      where,
      data: {
        due: new Date(),
        fsrs: {
          ...(state.fsrs as object),
          due: new Date().toISOString(),
          last_review: new Date(Date.now() - first).toISOString(),
        },
      },
    });
    const again = (await session(owner)).cards.find((c) => c.blockId === b!.blockId)!;
    expect(again.isNew).toBe(false);
    expect(again.next[2]).toBeGreaterThan(first);
    const o = await overview(owner);
    expect(o).toMatchObject({ streak: 1, newLeft: 18 });
    expect(o.decks[0]).toMatchObject({ due: 2, fresh: 0 });
    expect(o.days).toHaveLength(84);
    expect(o.days.at(-1)!.count).toBe(2);
  });

  it('nimmt die letzte Bewertung zurück', async () => {
    const id = await deck('Rück');
    await add(owner, id, [{ front: 'x', back: 'y' }]);
    const [card] = (await session(owner)).cards;
    const first = (await review(owner, card!, 3)).body.reviewId;
    const before = await db.cardState.findFirstOrThrow();
    const second = (await review(owner, card!, 1)).body.reviewId;
    expect((await owner.del(`/api/cards/reviews/${first}`)).status).toBe(409);
    expect((await owner.del(`/api/cards/reviews/${second}`)).status).toBe(204);
    expect(await db.cardState.findFirstOrThrow()).toEqual(before);
    expect((await owner.del(`/api/cards/reviews/${first}`)).status).toBe(204);
    expect(await db.cardState.count()).toBe(0);
    expect((await session(owner)).cards[0]!.isNew).toBe(true);
  });

  it('hält das Tageslimit für neue Karten ein, Üben zeigt trotzdem alle', async () => {
    const id = await deck('Viele');
    await add(
      owner,
      id,
      Array.from({ length: 5 }, (_, i) => ({ front: `F${i}`, back: `A${i}` })),
      true,
    );
    const set = (newPerDay: number) =>
      owner.put(`/api/workspaces/${ws}/cards/settings`, { newPerDay });
    expect((await set(-1)).status).toBe(422);
    expect((await set(2)).status).toBe(204);
    const s = await session(owner);
    expect(s.cards).toHaveLength(2);
    await review(owner, s.cards[0]!, 4);
    expect((await session(owner)).cards).toHaveLength(1);
    expect(await overview(owner)).toMatchObject({ newPerDay: 2, newLeft: 1 });
    expect((await session(owner, `?deck=${id}&all=1`)).cards).toHaveLength(5);
  });

  it('Text ändern behält den Stand, gelöschte Karten verschwinden', async () => {
    const id = await deck('Stabil');
    await add(owner, id, [{ front: 'alt', back: 'x' }], true);
    const [card] = (await session(owner)).cards;
    await review(owner, card!, 1);
    const conn = await app
      .get(CollabService)
      .hocuspocus.openDirectConnection(`page:${id}`, { userId: ownerId, pageId: id });
    await conn.transact((doc) => {
      const el = doc.getXmlFragment('default').get(0) as unknown as {
        get(i: number): { insert(i: number, s: string): void };
      };
      el.get(0).insert(0, 'ganz ');
    });
    await conn.disconnect();
    const [same] = (await session(owner)).cards;
    expect(plain(same!.front)).toBe('ganz alt');
    expect(same).toMatchObject({ blockId: card!.blockId, isNew: false });
    const c2 = await app
      .get(CollabService)
      .hocuspocus.openDirectConnection(`page:${id}`, { userId: ownerId, pageId: id });
    await c2.transact((doc) => doc.getXmlFragment('default').delete(0, 1));
    await c2.disconnect();
    expect((await overview(owner)).decks[0]).toMatchObject({ total: 0, due: 0, fresh: 0 });
    expect((await review(owner, card!, 3)).status).toBe(404);
  });

  it('Rechte: lesen genügt zum Lernen, mit eigenem Stand; Fremdes bleibt verborgen', async () => {
    const { client: member, userId } = await addMember(app, owner, ws, 'member@test.local');
    const secret = await deck('Geheim', 'PRIVATE');
    const shared = await deck('Geteilt', 'PRIVATE');
    await owner.put(`/api/pages/${shared}/permissions`, { userId, level: 'view' });
    for (const id of [secret, shared]) await add(owner, id, [{ front: 'f', back: 'b' }]);
    const all = (await session(owner)).cards;
    const mine = (await session(member)).cards;
    expect(mine.map((c) => c.pageId)).toEqual([shared]);
    expect((await overview(member)).decks).toMatchObject([{ title: 'Geteilt', canEdit: false }]);
    expect((await member.get(`/api/workspaces/${ws}/cards/session?deck=${secret}`)).status).toBe(
      404,
    );
    expect(
      (
        await review(
          member,
          all.find((c) => c.pageId === secret)!,
          3,
        )
      ).status,
    ).toBe(404);
    expect((await add(member, secret, [{ front: 'a', back: 'b' }])).status).toBe(404);
    expect((await add(member, shared, [{ front: 'a', back: 'b' }])).status).toBe(403);
    // Eigener Stand: die Bewertung des Mitglieds ändert beim Owner nichts
    const r = await review(member, mine[0]!, 4);
    expect(r.status).toBe(201);
    expect((await session(member)).cards).toHaveLength(0);
    expect((await session(owner)).cards).toHaveLength(2);
    expect((await owner.del(`/api/cards/reviews/${r.body.reviewId}`)).status).toBe(404);
    // Ohne Mitgliedschaft nicht einmal der Bereich
    const other = new Client(app);
    expect((await other.get(`/api/workspaces/${ws}/cards`)).status).toBe(401);
  });

  it('prüft Eingaben, Sperre und ob die Seite ein Stapel ist', async () => {
    const id = await deck('Keiner', 'TEAM', false);
    await add(owner, id, [{ front: 'a', back: 'b' }]);
    expect((await overview(owner)).decks).toEqual([]);
    expect((await owner.get(`/api/workspaces/${ws}/cards/session?deck=${id}`)).status).toBe(404);
    expect((await add(owner, id, [])).status).toBe(422);
    expect((await add(owner, id, [{ front: ' ', back: 'b' }])).status).toBe(422);
    expect((await review(owner, { pageId: id, blockId: 'x', reverse: false }, 5)).status).toBe(422);
    await owner.patch(`/api/pages/${id}`, { settings: { locked: true } });
    expect((await add(owner, id, [{ front: 'a', back: 'b' }])).status).toBe(403);
  });
});
