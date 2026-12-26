import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type {
  MealDto,
  RecipeDetailDto,
  RecipeDto,
  RecipeSavedDto,
  ShoppingItemDto,
} from '@jotion/shared';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/infra/prisma.service';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Kochbuch: gehört allen Mitgliedern, "nur für mich" sieht wirklich nur eine Person */
const recipePage = `<html><head><meta property="og:site_name" content="Beispielküche">
  <script type="application/ld+json">{"@type":"Recipe","name":"Linsensuppe","image":"/suppe.png",
  "author":{"name":"Alex"},"recipeYield":"4 Portionen","totalTime":"PT40M",
  "recipeIngredient":["250 g Linsen","2 Karotten"],
  "recipeInstructions":[{"@type":"HowToStep","text":"30 Minuten kochen."}]}</script></head></html>`;

let app: NestFastifyApplication;
let owner: Client;
let other: Client;
let ws: string;
let site: Server;
let base: string;

beforeAll(async () => {
  const png = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: '#c63' },
  })
    .png()
    .toBuffer();
  site = createServer((req, res) => {
    if (req.url === '/intern') return res.writeHead(302, { location: 'http://10.0.0.1/' }).end();
    if (req.url === '/weg') return res.writeHead(500).end();
    if (req.url === '/suppe.png')
      return res.writeHead(200, { 'content-type': 'image/png' }).end(png);
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end(req.url === '/text' ? '<p>Nur Text</p>' : recipePage);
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
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const save = async (body: object, c = owner) => {
  const res = await c.post(`/api/workspaces/${ws}/recipes`, body);
  expect(res.status).toBe(201);
  return res.body as RecipeDetailDto;
};
const recipes = async (c = owner) =>
  (await c.get(`/api/workspaces/${ws}/recipes`)).body as RecipeDto[];
const meals = async (c = owner) =>
  (await c.get(`/api/workspaces/${ws}/meals?from=2026-05-04&to=2026-05-10`)).body as MealDto[];
const shopping = async (c = owner) =>
  (await c.get(`/api/workspaces/${ws}/shopping`)).body as ShoppingItemDto[];
const buy = (items: object[], c = owner) => c.post(`/api/workspaces/${ws}/shopping`, { items });
const summary = async (c = owner) =>
  (await c.get(`/api/workspaces/${ws}/recipes/summary?day=2026-05-04`)).body;

describe('Rezepte', () => {
  it('gehören allen Mitgliedern; Favorit und Sterne jedem selbst', async () => {
    const r = await save({
      title: 'Lasagne',
      servings: 4,
      ingredients: ['# Soße', '500 g Hackfleisch'],
      steps: ['20 Minuten kochen'],
      tags: ['#Familie', 'familie'],
      category: 'main',
      nutrition: { calories: '600 kcal' },
    });
    expect(r).toMatchObject({ mine: true, private: false, tags: ['Familie'], cookedCount: 0 });
    const res = await other.patch(`/api/recipes/${r.id}`, { note: 'Mehr Salz', nutrition: null });
    expect(res.body).toMatchObject({ note: 'Mehr Salz', nutrition: null, mine: false });
    expect(
      (await owner.put(`/api/recipes/${r.id}/mark`, { favorite: true, rating: 5 })).status,
    ).toBe(204);
    await other.put(`/api/recipes/${r.id}/mark`, { rating: 2 });
    expect((await recipes())[0]).toMatchObject({
      favorite: true,
      rating: 5,
      average: 3.5,
      ratings: 2,
    });
    expect((await recipes(other))[0]).toMatchObject({ favorite: false, rating: 2 });
    for (const day of ['2026-05-04', '2026-05-04', '2026-05-02'])
      await other.post(`/api/recipes/${r.id}/cooked`, { day });
    expect((await owner.get(`/api/recipes/${r.id}`)).body).toMatchObject({
      lastCookedOn: '2026-05-04',
      cookedCount: 1,
    });
    expect((await other.del(`/api/recipes/${r.id}`)).status).toBe(204);
    expect(await recipes()).toEqual([]);
  });

  it('prüft Eingaben', async () => {
    const { id } = await save({ title: 'x' });
    for (const body of [
      { title: ' ' },
      { image: 'javascript:alert(1)' },
      { image: '/api/files/../auth/me' },
      { servings: 0 },
      { category: 'fremd' },
      { fremd: 1 },
      { ingredients: ['x'.repeat(400)] },
      { nutrition: { fremd: '1' } },
    ])
      expect((await owner.patch(`/api/recipes/${id}`, body)).status, JSON.stringify(body)).toBe(
        422,
      );
    expect((await owner.put(`/api/recipes/${id}/mark`, { rating: 6 })).status).toBe(422);
  });
});

describe('Import', () => {
  const load = (url: string, c = owner, extra = {}) =>
    c.post(`/api/workspaces/${ws}/recipes/import`, { url, ...extra });

  it('holt Rezept und Bild, dieselbe Adresse nur einmal', async () => {
    const res = await load(`${base}/suppe?utm_source=x`);
    expect(res.status).toBe(201);
    const r = res.body as RecipeSavedDto;
    expect(r).toMatchObject({
      title: 'Linsensuppe',
      sourceUrl: `${base}/suppe`,
      sourceName: 'Alex, Beispielküche',
      servings: 4,
      totalMinutes: 40,
      category: 'soup',
      ingredients: ['250 g Linsen', '2 Karotten'],
      steps: ['30 Minuten kochen.'],
      existing: false,
    });
    expect(r.image).toMatch(/^\/api\/files\/[0-9a-f-]{36}$/);
    const file = await app
      .get(PrismaService)
      .client.file.findUniqueOrThrow({ where: { id: r.image!.split('/').at(-1) } });
    expect(file).toMatchObject({ mime: 'image/webp', width: 1600, height: 800 });
    expect((await load(`${base}/suppe`, other)).body).toMatchObject({ id: r.id, existing: true });
  });

  it('meldet Seiten ohne Rezept, Ausfälle und verbotene Ziele', async () => {
    for (const url of [
      `${base}/text`,
      `${base}/weg`,
      `${base}/intern`,
      'http://10.0.0.5/',
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd',
    ])
      expect((await load(url)).status, url).toBe(400);
    expect(await recipes()).toEqual([]);
  });

  it('ein privates Rezept mit derselben Adresse verrät sich nicht', async () => {
    const own = (await load(`${base}/suppe`, other, { private: true })).body as RecipeSavedDto;
    const mine = (await load(`${base}/suppe`)).body as RecipeSavedDto;
    expect(mine.existing).toBe(false);
    expect(mine.id).not.toBe(own.id);
  });
});

describe('Nur für mich', () => {
  it('andere finden es nirgends, auch der Owner nicht', async () => {
    const r = await save({ title: 'Geheim', private: true, ingredients: ['1 Ei'] }, other);
    const plan = await other.post(`/api/workspaces/${ws}/meals`, {
      day: '2026-05-04',
      slot: 'dinner',
      meal: { recipeId: r.id },
    });
    expect(plan.body).toMatchObject({ title: 'Geheim', private: true });
    await buy([{ name: 'Ei', parts: [{ amount: 1, unit: null }], recipeIds: [r.id] }], other);

    for (const res of [
      await owner.get(`/api/recipes/${r.id}`),
      await owner.patch(`/api/recipes/${r.id}`, { title: 'x' }),
      await owner.del(`/api/recipes/${r.id}`),
      await owner.put(`/api/recipes/${r.id}/mark`, { favorite: true }),
      await owner.post(`/api/recipes/${r.id}/cooked`, { day: '2026-05-04' }),
      await owner.post(`/api/workspaces/${ws}/meals`, {
        day: '2026-05-04',
        slot: 'dinner',
        meal: { recipeId: r.id },
      }),
      await owner.patch(`/api/meals/${plan.body.id}`, { slot: 'lunch' }),
      await owner.del(`/api/meals/${plan.body.id}`),
      await buy([{ name: 'Milch', recipeIds: [r.id] }]),
    ])
      expect(res.status).toBe(404);
    const seen = JSON.stringify([
      await recipes(),
      await meals(),
      await shopping(),
      await summary(),
    ]);
    expect(seen).not.toContain('Geheim');
    expect(seen).not.toContain(r.id);
    expect(await summary()).toEqual({ recipes: 0, shopping: 1, today: null });
    expect(await summary(other)).toEqual({ recipes: 1, shopping: 1, today: 'Geheim' });
    // Auch das Ereignis geht nur an die eine Person
    const events = await app.get(PrismaService).client.changeEvent.findMany({
      where: { type: 'recipes.changed' },
      orderBy: { id: 'asc' },
    });
    expect(events.map((e) => [(e.payload as { part: string }).part, !!e.audienceUserId])).toEqual([
      ['recipes', true],
      ['meals', true],
      ['shopping', false],
    ]);
    expect(JSON.stringify(events.map((e) => e.payload))).not.toContain('Geheim');
  });

  it('umschalten kann nur, wer es angelegt hat', async () => {
    const r = await save({ title: 'Lasagne' });
    expect((await other.patch(`/api/recipes/${r.id}`, { private: true })).status).toBe(403);
    expect((await owner.patch(`/api/recipes/${r.id}`, { private: true })).status).toBe(200);
    expect(await recipes(other)).toEqual([]);
    await owner.patch(`/api/recipes/${r.id}`, { private: false });
    expect(await recipes(other)).toHaveLength(1);
  });
});

describe('Essensplan', () => {
  it('Rezept und freier Text, verschieben, Portionen, löschen', async () => {
    const r = await save({ title: 'Lasagne', servings: 4 });
    const add = (body: object, c = owner) => c.post(`/api/workspaces/${ws}/meals`, body);
    const a = (await add({ day: '2026-05-04', slot: 'dinner', meal: { recipeId: r.id } })).body;
    expect(a).toMatchObject({ title: 'Lasagne', servings: 4 });
    const b = (await add({ day: '2026-05-04', slot: 'lunch', meal: { text: 'Reste' } }, other))
      .body;
    expect(b).toMatchObject({ title: 'Reste', recipeId: null, servings: null });
    expect(
      (await other.patch(`/api/meals/${a.id}`, { day: '2026-05-06', servings: 6 })).body,
    ).toMatchObject({ day: '2026-05-06', slot: 'dinner', servings: 6 });
    expect((await meals()).map((m) => m.title)).toEqual(['Reste', 'Lasagne']);
    expect((await summary()).today).toBe('Reste');
    expect((await other.del(`/api/meals/${b.id}`)).status).toBe(204);
    // Mit dem Rezept geht auch der Eintrag
    await owner.del(`/api/recipes/${r.id}`);
    expect(await meals()).toEqual([]);
    for (const body of [
      { day: 'morgen', slot: 'dinner', meal: { text: 'x' } },
      { day: '2026-05-04', slot: 'nachts', meal: { text: 'x' } },
      { day: '2026-05-04', slot: 'dinner', meal: { text: '' } },
    ])
      expect((await add(body)).status).toBe(422);
    expect(
      (await owner.get(`/api/workspaces/${ws}/meals?from=2026-01-01&to=2026-12-31`)).status,
    ).toBe(422);
  });
});

describe('Einkaufsliste', () => {
  it('zählt gleiche Waren zusammen und sortiert nach Abteilung', async () => {
    const r = await save({ title: 'Brot' });
    await buy([
      { name: 'Mehl', parts: [{ amount: 800, unit: 'g' }], recipeIds: [r.id] },
      { name: 'Tomaten' },
      { name: 'Tomate', parts: [{ amount: 3, unit: null }] },
    ]);
    const list = (await buy([{ name: 'Mehl', parts: [{ amount: 1, unit: 'kg' }] }], other))
      .body as ShoppingItemDto[];
    expect(list).toMatchObject([
      {
        name: 'Mehl',
        parts: [{ amount: 1800, unit: 'g' }],
        department: 'pantry',
        recipes: [{ id: r.id, title: 'Brot' }],
      },
      { name: 'Tomaten', parts: [{ amount: 3, unit: null }], department: 'produce' },
    ]);
  });

  it('gleichzeitiges Eintragen verliert nichts', async () => {
    const add = (c: Client) => buy([{ name: 'Milch', parts: [{ amount: 1, unit: 'l' }] }], c);
    const all = await Promise.all([add(owner), add(other), add(owner), add(other)]);
    expect(all.map((x) => x.status)).toEqual([201, 201, 201, 201]);
    expect(await shopping()).toMatchObject([{ parts: [{ amount: 4, unit: 'l' }] }]);
  });

  it('abhaken, wieder öffnen, ändern, aufräumen', async () => {
    const [milk] = (await buy([{ name: 'Milch', parts: [{ amount: 1, unit: 'l' }] }])).body;
    expect((await other.patch(`/api/shopping/${milk.id}`, { done: true })).body).toMatchObject({
      done: true,
      doneBy: expect.any(String),
    });
    expect((await summary()).shopping).toBe(0);
    // Abgehaktes bleibt liegen, die neue Milch ist ein eigener Eintrag
    await buy([{ name: 'Milch', parts: [{ amount: 2, unit: 'l' }] }]);
    expect(await shopping()).toHaveLength(2);
    // Wieder geöffnet wird daraus eine
    await owner.patch(`/api/shopping/${milk.id}`, { done: false });
    const [one, ...rest] = await shopping();
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ done: false, parts: [{ amount: 3, unit: 'l' }] });
    expect(
      (
        await owner.patch(`/api/shopping/${one!.id}`, {
          name: 'Hafermilch',
          parts: [],
          department: 'drinks',
        })
      ).body,
    ).toMatchObject({ name: 'Hafermilch', parts: [], department: 'drinks' });
    await buy([{ name: 'Brot' }]);
    await owner.patch(`/api/shopping/${one!.id}`, { done: true });
    expect((await other.del(`/api/workspaces/${ws}/shopping/done`)).status).toBe(204);
    const [bread] = await shopping();
    expect(bread).toMatchObject({ name: 'Brot', department: 'bakery' });
    expect((await owner.del(`/api/shopping/${bread!.id}`)).status).toBe(204);
    expect(await shopping()).toEqual([]);
    for (const items of [[], [{ name: '' }], [{ name: 'x', parts: [{ amount: 0, unit: 'g' }] }]])
      expect((await buy(items)).status).toBe(422);
  });
});

describe('Zugriff', () => {
  it('Gäste und Fremde kommen nirgends heran', async () => {
    const r = await save({ title: 'Lasagne' });
    const [item] = (await buy([{ name: 'Milch' }])).body;
    const meal = (
      await owner.post(`/api/workspaces/${ws}/meals`, {
        day: '2026-05-04',
        slot: 'dinner',
        meal: { recipeId: r.id },
      })
    ).body;
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Offen' })).body;
    const link = (await owner.post(`/api/pages/${page.id}/share-links`, { level: 'edit' })).body;
    const guest = new Client(app);
    await guest.post(`/api/share/${link.url.split('/share/')[1]}/join`, { name: 'Gast' });
    const tries = (c: Client) => [
      c.get(`/api/workspaces/${ws}/recipes`),
      c.get(`/api/workspaces/${ws}/recipes/summary?day=2026-05-04`),
      c.post(`/api/workspaces/${ws}/recipes`, { title: 'x' }),
      c.post(`/api/workspaces/${ws}/recipes/import`, { url: `${base}/suppe` }),
      c.get(`/api/recipes/${r.id}`),
      c.patch(`/api/recipes/${r.id}`, { title: 'x' }),
      c.del(`/api/recipes/${r.id}`),
      c.put(`/api/recipes/${r.id}/mark`, { favorite: true }),
      c.post(`/api/recipes/${r.id}/cooked`, { day: '2026-05-04' }),
      c.get(`/api/workspaces/${ws}/meals?from=2026-05-04&to=2026-05-04`),
      c.patch(`/api/meals/${meal.id}`, { slot: 'lunch' }),
      c.del(`/api/meals/${meal.id}`),
      c.get(`/api/workspaces/${ws}/shopping`),
      buy([{ name: 'x' }], c),
      c.patch(`/api/shopping/${item.id}`, { done: true }),
      c.del(`/api/shopping/${item.id}`),
      c.del(`/api/workspaces/${ws}/shopping/done`),
    ];
    for (const res of await Promise.all(tries(guest))) expect(res.status).toBe(404);
    for (const res of await Promise.all(tries(new Client(app)))) expect(res.status).toBe(401);
    expect(await recipes()).toMatchObject([{ title: 'Lasagne', cookedCount: 0 }]);
    expect(await shopping()).toMatchObject([{ done: false }]);
  });
});
