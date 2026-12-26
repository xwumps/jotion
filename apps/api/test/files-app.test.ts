import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import type { FileItemDto, FileListDto, FileSummaryDto } from '@jotion/shared';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FilesService } from '../src/files/files.service';
import { addMember, Client, createTestApp, PASSWORD, resetState, setupOwner } from './helpers';

let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
let member: Client;
let memberId: string;
let ws: string;

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  ({ client: owner, workspaceId: ws } = await setupOwner(app));
  ({ client: member, userId: memberId } = await addMember(app, owner, ws, 'mia@test.local'));
});

async function upload(c: Client, url: string, data: Buffer | string, filename: string) {
  const boundary = '----jotiontest';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ),
    Buffer.from(data),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await app.inject({
    method: 'POST',
    url,
    payload,
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      cookie: c.cookie!,
    },
  });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
const shelve = (c: Client, data: Buffer | string, name: string, folder?: string) =>
  upload(c, `/api/workspaces/${ws}/shelf${folder ? `?folder=${folder}` : ''}`, data, name);
const loose = (c: Client, data: Buffer | string, name: string) =>
  upload(c, `/api/workspaces/${ws}/uploads`, data, name);
const image = (width = 900) =>
  sharp({ create: { width, height: 600, channels: 3, background: '#996633' } })
    .png()
    .toBuffer();

const newPage = async (c: Client, title: string, extra: object = {}) =>
  (await c.post(`/api/workspaces/${ws}/pages`, { title, scope: 'TEAM', ...extra })).body
    .id as string;
/** Block mit der Datei, wie ihn die Projektion einer Seite anlegt */
const place = (pageId: string, fileId: string, blockId = 'b1') =>
  db.blockReference.create({ data: { pageId, blockId, targetType: 'file', targetId: fileId } });

const list = async (c: Client, query = ''): Promise<FileListDto> => {
  const res = await c.get(`/api/workspaces/${ws}/files${query}`);
  expect(res.status).toBe(200);
  return res.body;
};
const names = async (c: Client, query = '') => (await list(c, query)).items.map((f) => f.name);
const summary = async (c: Client): Promise<FileSummaryDto> =>
  (await c.get(`/api/workspaces/${ws}/files/summary`)).body;
const raw = (c: Client, url: string) =>
  app.inject({ method: 'GET', url, headers: { cookie: c.cookie! } });

describe('Dateien auf Seiten', () => {
  it('findet Blöcke, Datei-Spalten und Titelbilder mit ihrer Seite', async () => {
    const page = await newPage(owner, 'Biologie');
    const block = (await loose(owner, 'Zelle', 'zelle.txt')).body;
    await place(page, block.id, 'zelle');
    const cover = (await loose(owner, await image(), 'cover.png')).body;
    await owner.patch(`/api/pages/${page}`, { cover: { type: 'file', fileId: cover.id } });

    const database = (
      await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Rechnungen', scope: 'TEAM' })
    ).body;
    const prop = (
      await owner.post(`/api/databases/${database.id}/properties`, { name: 'Beleg', type: 'files' })
    ).body;
    const cell = (await loose(owner, '%PDF-1.4 x', 'beleg.pdf')).body;
    const row = await owner.post(`/api/databases/${database.id}/rows`, {
      title: 'Strom',
      values: { [prop.id]: [{ type: 'file', fileId: cell.id, name: 'beleg.pdf' }] },
    });
    expect(row.status).toBe(201);
    // Hochgeladen, aber nirgends eingefügt: taucht nicht auf
    await loose(owner, 'nirgends', 'nirgends.txt');

    const items = (await list(member, '?sort=name&dir=asc')).items;
    expect(items.map((f) => [f.name, f.kind, f.shelf, f.pages[0]?.title])).toEqual([
      ['beleg.pdf', 'pdf', false, 'Strom'],
      ['cover.png', 'image', false, 'Biologie'],
      ['zelle.txt', 'document', false, 'Biologie'],
    ]);
    expect(items[2]!.pages).toEqual([
      { id: page, title: 'Biologie', icon: null, blockId: 'zelle' },
    ]);
    expect(await names(member, '?kind=image,pdf&sort=size&dir=asc')).toEqual([
      'beleg.pdf',
      'cover.png',
    ]);
    // Suche im Namen und im Titel der Seite
    expect(await names(member, '?q=ZELLE')).toEqual(['zelle.txt']);
    expect((await names(member, '?q=biolog')).sort()).toEqual(['cover.png', 'zelle.txt']);
    expect(await names(member, '?q=%25')).toEqual([]);

    expect((await owner.del(`/api/pages/${page}`)).status).toBe(204);
    expect(await names(member)).toEqual(['beleg.pdf']);
  });

  it('verrät nichts über Dateien gesperrter Seiten', async () => {
    const secret = await newPage(owner, 'Geheime Seite');
    const child = await newPage(owner, 'Unterseite', { parentId: secret });
    const open = await newPage(owner, 'Offen');
    const onlySecret = (await loose(owner, 'geheim', 'geheim.txt')).body;
    const both = (await loose(owner, 'beides', 'beides.txt')).body;
    await place(child, onlySecret.id);
    await place(secret, both.id);
    await place(open, both.id);
    const mine = await newPage(member, 'Privat', { scope: 'PRIVATE' });
    const own = (await loose(member, 'privat', 'privat.txt')).body;
    await place(mine, own.id);
    const lock = await owner.put(`/api/pages/${secret}/permissions`, {
      userId: memberId,
      level: 'none',
    });
    expect(lock.status).toBeLessThan(300);

    const seen = await list(member);
    expect(seen.items.map((f) => f.name).sort()).toEqual(['beides.txt', 'privat.txt']);
    expect(seen.items.find((f) => f.id === both.id)!.pages.map((p) => p.title)).toEqual(['Offen']);
    const total = await summary(member);
    expect(total).toMatchObject({ count: 2, size: 12 });
    for (const body of [seen, total, await list(member, '?q=geheim')])
      expect(JSON.stringify(body)).not.toMatch(/geheim|Unterseite/i);
    expect(
      (await member.get(`/api/workspaces/${ws}/files/zip?ids=${both.id},${onlySecret.id}`)).status,
    ).toBe(404);
    const target = await newPage(member, 'Ziel');
    expect(
      (await member.post(`/api/files/${onlySecret.id}/insert`, { pageId: target })).status,
    ).toBe(404);
    // Auch der Owner sieht nichts von privaten Seiten anderer
    expect((await names(owner)).sort()).toEqual(['beides.txt', 'geheim.txt']);
  });

  it('ist für Gäste und Fremde gesperrt', async () => {
    const page = await newPage(owner, 'Geteilt');
    const link = (await owner.post(`/api/pages/${page}/share-links`, { level: 'edit' })).body;
    const guest = new Client(app);
    const token = new URL(link.url).pathname.split('/').pop()!;
    expect((await guest.post(`/api/share/${token}/join`, { name: 'Alex Gast' })).status).toBe(200);
    const other = (await owner.post('/api/workspaces', { name: 'Anderer' })).body.id;
    const { client: outsider } = await addMember(app, owner, other, 'out@test.local');
    const file = (await shelve(owner, 'x', 'x.txt')).body;
    for (const c of [guest, outsider]) {
      expect((await c.get(`/api/workspaces/${ws}/files`)).status).toBe(404);
      expect((await c.get(`/api/workspaces/${ws}/files/summary`)).status).toBe(404);
      expect((await c.get(`/api/workspaces/${ws}/files/zip?ids=${file.id}`)).status).toBe(404);
      expect((await shelve(c, 'x', 'x.txt')).status).toBe(404);
      expect((await c.post(`/api/workspaces/${ws}/file-folders`, { name: 'x' })).status).toBe(404);
      expect((await raw(c, file.url)).statusCode).toBe(404);
    }
    expect((await new Client(app).get(`/api/workspaces/${ws}/files`)).status).toBe(401);
  });

  it('lädt in Schritten nach', async () => {
    const page = await newPage(owner, 'Viele');
    const user = await db.user.findFirstOrThrow();
    await db.file.createMany({
      data: Array.from({ length: 130 }, (_, i) => ({
        workspaceId: ws,
        storageKey: `${ws}/n${i}.txt`,
        mime: 'text/plain',
        size: 5,
        sha256: 'x',
        originalName: `n${String(i).padStart(3, '0')}.txt`,
        uploadedById: user.id,
      })),
    });
    const all = await db.file.findMany({ where: { workspaceId: ws } });
    await db.blockReference.createMany({
      data: all.map((f, i) => ({
        pageId: page,
        blockId: `b${i}`,
        targetType: 'file',
        targetId: f.id,
      })),
    });
    const got: FileItemDto[] = [];
    let next: number | null = 0;
    // Gleiche Größe: die Reihenfolge muss trotzdem fest sein
    while (next !== null) {
      const step: FileListDto = await list(owner, `?sort=size&offset=${next}`);
      got.push(...step.items);
      next = step.next;
    }
    expect(new Set(got.map((f) => f.id)).size).toBe(130);
    expect(await names(owner, '?sort=name&dir=asc&offset=128')).toEqual(['n128.txt', 'n129.txt']);
  });
});

describe('Private Ablage', () => {
  it('gehört nur einer Person, mit Ordnern, Umbenennen und Löschen', async () => {
    const folder = (await owner.post(`/api/workspaces/${ws}/file-folders`, { name: 'Schule' }))
      .body;
    expect(
      (await owner.post(`/api/workspaces/${ws}/file-folders`, { name: 'Schule' })).status,
    ).toBe(409);
    const file = (await shelve(owner, 'hallo', 'notiz.txt', folder.id)).body;
    await shelve(owner, 'frei', 'frei.txt');
    expect(await names(owner, `?folder=${folder.id}`)).toEqual(['notiz.txt']);
    expect(await names(owner, '?folder=none')).toEqual(['frei.txt']);
    expect(await names(owner, '?where=pages')).toEqual([]);
    expect(await summary(owner)).toMatchObject({
      count: 2,
      size: 9,
      shelf: { count: 2, size: 9 },
      folders: [{ id: folder.id, name: 'Schule', count: 1 }],
      kinds: [{ kind: 'document', count: 2, size: 9 }],
    });

    // Andere sehen, öffnen, ändern und löschen nichts davon, auch nicht mit der ID
    expect(await names(member)).toEqual([]);
    expect(await summary(member)).toMatchObject({ count: 0, size: 0, folders: [], largest: [] });
    expect((await raw(member, file.url)).statusCode).toBe(404);
    expect((await raw(member, `${file.url}?thumb=1`)).statusCode).toBe(404);
    expect((await member.patch(`/api/files/${file.id}`, { name: 'x' })).status).toBe(404);
    expect(
      (await member.post(`/api/workspaces/${ws}/files/delete`, { ids: [file.id] })).status,
    ).toBe(404);
    expect((await member.patch(`/api/file-folders/${folder.id}`, { name: 'x' })).status).toBe(404);
    expect((await member.del(`/api/file-folders/${folder.id}`)).status).toBe(404);
    expect((await shelve(member, 'x', 'x.txt', folder.id)).status).toBe(404);

    expect((await owner.patch(`/api/files/${file.id}`, { name: 'neu.txt' })).status).toBe(204);
    expect((await raw(owner, `${file.url}?download=1`)).headers['content-disposition']).toContain(
      'neu.txt',
    );
    // Ordner löschen behält die Dateien
    expect((await owner.del(`/api/file-folders/${folder.id}`)).status).toBe(204);
    expect((await names(owner, '?folder=none')).sort()).toEqual(['frei.txt', 'neu.txt']);

    const { storageKey } = await db.file.findUniqueOrThrow({ where: { id: file.id } });
    const storage = app.get(FilesService).storage;
    expect(await storage.exists(storageKey)).toBe(true);
    expect(
      (await owner.post(`/api/workspaces/${ws}/files/delete`, { ids: [file.id] })).status,
    ).toBe(204);
    expect(await names(owner)).toEqual(['frei.txt']);
    expect(await storage.exists(storageKey)).toBe(false);
    expect((await raw(owner, file.url)).statusCode).toBe(404);
  });

  it('fügt in Seiten ein; dort bleibt die Datei auch nach dem Löschen aus der Ablage', async () => {
    const file = (await shelve(owner, await image(), 'foto.png')).body;
    const page = await newPage(owner, 'Album');
    expect((await owner.post(`/api/files/${file.id}/insert`, { pageId: page })).status).toBe(204);
    const [item] = (await list(member)).items;
    expect(item).toMatchObject({ id: file.id, shelf: false, folderId: null });
    expect(item!.pages.map((p) => p.title)).toEqual(['Album']);
    expect((await raw(member, file.url)).statusCode).toBe(200);
    // Von der Seite aus ist sie nur sichtbar, nicht änderbar
    expect(
      (await member.post(`/api/workspaces/${ws}/files/delete`, { ids: [file.id] })).status,
    ).toBe(404);

    await owner.post(`/api/workspaces/${ws}/files/delete`, { ids: [file.id] });
    expect((await list(owner)).items).toMatchObject([{ id: file.id, shelf: false }]);
    expect((await raw(member, file.url)).statusCode).toBe(200);

    // Ohne Schreibrecht, auf gesperrte Seiten und in Datenbanken geht es nicht
    const other = (await shelve(member, 'x', 'x.txt')).body;
    await owner.put(`/api/pages/${page}/permissions`, { userId: memberId, level: 'view' });
    expect((await member.post(`/api/files/${other.id}/insert`, { pageId: page })).status).toBe(403);
    const database = (
      await member.post(`/api/workspaces/${ws}/databases`, { title: 'DB', scope: 'TEAM' })
    ).body;
    expect(
      (await member.post(`/api/files/${other.id}/insert`, { pageId: database.id })).status,
    ).toBe(400);
  });

  it('prüft Eingaben', async () => {
    for (const q of ['?kind=exe', '?sort=owner', '?offset=-1', '?folder=abc', '?foo=1'])
      expect((await owner.get(`/api/workspaces/${ws}/files${q}`)).status).toBe(422);
    const file = (await shelve(owner, 'x', 'x.txt')).body;
    expect((await owner.patch(`/api/files/${file.id}`, { name: '  ' })).status).toBe(422);
    expect((await owner.patch(`/api/files/${file.id}`, { mime: 'text/html' })).status).toBe(422);
    expect((await owner.post(`/api/workspaces/${ws}/files/delete`, { ids: [] })).status).toBe(422);
    expect((await owner.post(`/api/workspaces/${ws}/file-folders`, { name: '' })).status).toBe(422);
    expect((await owner.get(`/api/workspaces/${ws}/files/zip?ids=1`)).status).toBe(422);
    expect((await shelve(owner, '', 'leer.txt')).status).toBe(400);
  });

  it('liefert kleine Vorschaubilder und ein ZIP mit eindeutigen Namen', async () => {
    const a = (await shelve(owner, await image(1200), 'bild.png')).body;
    const b = (await shelve(owner, 'zwei', 'gleich.txt')).body;
    const c = (await shelve(owner, 'drei', 'gleich.txt')).body;
    const thumb = await raw(owner, `${a.url}?thumb=1`);
    expect(thumb.headers['content-type']).toBe('image/webp');
    expect((await sharp(thumb.rawPayload).metadata()).width).toBe(480);
    expect((await raw(owner, `${b.url}?thumb=1`)).statusCode).toBe(404);

    const zip = await raw(
      owner,
      `/api/workspaces/${ws}/files/zip?ids=${[a.id, b.id, c.id].join(',')}`,
    );
    expect(zip.headers['content-type']).toBe('application/zip');
    const entries = unzipSync(new Uint8Array(zip.rawPayload));
    expect(Object.keys(entries).sort()).toEqual(['bild.png', 'gleich (2).txt', 'gleich.txt']);
    expect(strFromU8(entries['gleich.txt']!)).toBe('zwei');
  });

  it('steht im Export des Workspace, aber nur im eigenen', async () => {
    const folder = (await owner.post(`/api/workspaces/${ws}/file-folders`, { name: 'Schule' }))
      .body;
    await shelve(owner, 'inhalt', 'notiz.txt', folder.id);
    const paths = async (c: Client) =>
      Object.keys(
        unzipSync(new Uint8Array((await raw(c, `/api/workspaces/${ws}/export`)).rawPayload)),
      );
    expect(await paths(owner)).toContain('Anhänge/Ablage/Schule/notiz.txt');
    expect((await paths(member)).join()).not.toContain('notiz');
  });

  it('bleibt nach dem Löschen des Kontos für andere verborgen', async () => {
    const file = (await shelve(member, 'x', 'x.txt')).body;
    const gone = await member.del('/api/auth/me', { confirmName: 'mia', password: PASSWORD });
    expect(gone.status).toBeLessThan(300);
    expect(await names(owner)).toEqual([]);
    expect((await raw(owner, file.url)).statusCode).toBe(404);
  });
});
