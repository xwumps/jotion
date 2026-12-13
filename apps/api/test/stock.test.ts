import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockService, type StockHttp } from '../src/stock/stock.service';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** 1.3.6: Stockbilder über Openverse (nachgebildet, kein Netz im Test). */
let app: NestFastifyApplication;
let owner: Client;
let outsider: Client;
let ws: string;
const calls: string[] = [];
let png: Buffer;
const IMG = '3c5ac3b8-1a5b-4f6e-9f3a-2c1d0e9b8a71';

const json = (url: string, body: unknown, status = 200) => ({
  url,
  status,
  contentType: 'application/json',
  body: Buffer.from(JSON.stringify(body)),
  truncated: false,
  headers: {},
});

const fake: StockHttp = {
  async get(url) {
    calls.push(url);
    if (url.includes('q=Sonnenaufgang+am+Bergsee'))
      return json(url, { page_count: 0, results: [] });
    if (url.startsWith('https://api.openverse.org/v1/images/?'))
      return json(url, {
        page_count: 3,
        results: [
          {
            id: IMG,
            title: 'Bergsee',
            thumbnail: `https://api.openverse.org/v1/images/${IMG}/thumb/`,
            creator: 'Alex',
            license: 'by',
            license_version: '2.0',
            foreign_landing_url: 'https://www.flickr.com/photos/x/1',
            width: 1600,
            height: 900,
          },
          // Ohne https-Vorschau wird verworfen
          { id: 'x', thumbnail: 'http://example.com/a.jpg' },
        ],
      });
    if (url === `https://api.openverse.org/v1/images/${IMG}/`)
      return json(url, {
        id: IMG,
        title: 'Bergsee',
        url: 'https://live.staticflickr.com/1/bergsee.jpg',
        creator: 'Alex',
        license: 'by',
        license_version: '2.0',
        foreign_landing_url: 'https://www.flickr.com/photos/x/1',
      });
    if (url === 'https://live.staticflickr.com/1/bergsee.jpg')
      return { ...json(url, {}), contentType: 'image/png', body: png };
    return json(url, {}, 404);
  },
};

beforeAll(async () => {
  ({ app } = await createTestApp());
  app.get(StockService).http = fake;
  png = await sharp({
    create: { width: 32, height: 18, channels: 3, background: '#3366aa' },
  })
    .png()
    .toBuffer();
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  calls.length = 0;
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  const other = await owner.post('/api/workspaces', { name: 'Anderer' });
  outsider = (await addMember(app, owner, other.body.id, 'outsider@test.local')).client;
});

describe('Stockbilder', () => {
  it('sucht über den Server und liefert Vorschau und Herkunft', async () => {
    const res = await owner.get('/api/stock/images?q=Berge%20See&page=1');
    expect(res.status).toBe(200);
    expect(res.body.hasMore).toBe(true);
    expect(res.body.results).toEqual([
      {
        id: IMG,
        thumb: `https://api.openverse.org/v1/images/${IMG}/thumb/`,
        width: 1600,
        height: 900,
        credit: {
          title: 'Bergsee',
          author: 'Alex',
          license: 'CC BY 2.0',
          url: 'https://www.flickr.com/photos/x/1',
        },
      },
    ]);
    expect(calls[0]).toContain('q=Berge+See');
    expect((await owner.get('/api/stock/images?q=')).status).toBe(422);
    // Kein Treffer für den ganzen Titel: Suche mit dem längsten Wort
    calls.length = 0;
    const fallback = await owner.get('/api/stock/images?q=Sonnenaufgang%20am%20Bergsee');
    expect(fallback.body.results).toHaveLength(1);
    expect(calls[1]).toContain('q=Sonnenaufgang&');
  });

  it('importiert ein Bild als Datei des Workspace', async () => {
    const res = await owner.post(`/api/workspaces/${ws}/stock/import`, { id: IMG });
    expect(res.status).toBe(201);
    expect(res.body.file.mime).toBe('image/png');
    expect(res.body.credit.license).toBe('CC BY 2.0');
    const file = await owner.get(`/api/files/${res.body.file.id}`);
    expect(file.status).toBe(200);
    // Fremde Workspaces nicht, und dann auch kein Abruf nach außen
    calls.length = 0;
    expect((await outsider.post(`/api/workspaces/${ws}/stock/import`, { id: IMG })).status).toBe(
      404,
    );
    expect(calls).toEqual([]);
    // Unbekanntes Bild
    const missing = await owner.post(`/api/workspaces/${ws}/stock/import`, {
      id: '00000000-0000-4000-8000-000000000000',
    });
    expect(missing.status).toBe(404);
  });
});
