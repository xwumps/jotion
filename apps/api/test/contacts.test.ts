import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  MAX_CONTACTS,
  type ContactBirthdayDto,
  type ContactDto,
  type ContactImportDto,
} from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/infra/prisma.service';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Kontakte: persönliches Adressbuch, Geburtstage, vCard-Import und -Export */
let app: NestFastifyApplication;
let owner: Client;
let ownerId: string;
let other: Client;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(() => app?.close());
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  ownerId = (await owner.get('/api/auth/me')).body.user.id;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const url = () => `/api/workspaces/${ws}/contacts`;
const list = async (c = owner) => (await c.get(url())).body as ContactDto[];
const add = async (body: object, c = owner) => {
  const res = await c.post(url(), body);
  expect(res.status).toBe(201);
  return res.body as ContactDto;
};
const load = async (body: object) => {
  const res = await owner.post(`${url()}/import`, body);
  expect(res.status).toBe(200);
  return res.body as ContactImportDto;
};

describe('Anlegen und ändern', () => {
  it('Name genügt, alles andere lässt sich setzen und wieder leeren', async () => {
    const plain = await add({ name: ' Kim ' });
    expect(plain).toMatchObject({ name: 'Kim', phones: [], gifts: [], birthday: null, page: null });
    const full = {
      nickname: 'Lexi',
      phones: [{ label: 'mobile', value: '+49 171 1234567' }],
      emails: [{ label: 'home', value: 'alex@example.com' }],
      addresses: [{ label: 'home', value: 'Weg 1\n12345 Ort' }],
      birthday: '--02-29',
      groups: ['Familie', 'Schule'],
      note: 'Mag Käse',
      gifts: [{ id: 'a', text: 'Buch', done: false }],
      color: 'green',
      icon: { type: 'emoji', value: '🦊' },
      lastContact: '2026-12-01',
      remindWeeks: 4,
    };
    const alex = await add({ name: 'Alex', ...full });
    expect(alex).toMatchObject(full);
    const res = await owner.patch(`/api/contacts/${alex.id}`, {
      birthday: null,
      icon: null,
      lastContact: null,
      remindWeeks: null,
      gifts: [{ id: 'a', text: 'Buch', done: true }],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      nickname: 'Lexi',
      birthday: null,
      icon: null,
      lastContact: null,
      remindWeeks: null,
      gifts: [{ id: 'a', text: 'Buch', done: true }],
    });
    expect((await list()).map((c) => c.name)).toEqual(['Kim', 'Alex']);
    expect((await owner.get(`/api/contacts/${alex.id}`)).body).toEqual(res.body);
    expect((await owner.del(`/api/contacts/${alex.id}`)).status).toBe(204);
    expect(await list()).toHaveLength(1);
  });

  it('prüft Eingaben', async () => {
    for (const bad of [
      {},
      { name: ' ' },
      { name: 'A', birthday: '2011-02-29' },
      { name: 'A', phones: [{ label: 'fax', value: '1' }] },
      { name: 'A', color: 'neon' },
      { name: 'A', remindWeeks: 0 },
      { name: 'A', userId: ownerId },
    ])
      expect((await owner.post(url(), bad)).status, JSON.stringify(bad)).toBe(422);
  });

  it('Geburtstage in Kurzform', async () => {
    await add({ name: 'Kim' });
    const { id } = await add({ name: 'Alex', birthday: '2010-03-05', note: 'geheim' });
    await add({ name: 'Max', birthday: '2011-01-01' }, other);
    const res = (await owner.get(`${url()}/birthdays`)).body as ContactBirthdayDto[];
    expect(res).toEqual([{ id, name: 'Alex', birthday: '2010-03-05', color: null, icon: null }]);
  });

  it('höchstens so viele Kontakte wie erlaubt', async () => {
    await app.get(PrismaService).client.contact.createMany({
      data: Array.from({ length: MAX_CONTACTS }, (_, i) => ({
        userId: ownerId,
        workspaceId: ws,
        name: `K${i}`,
      })),
    });
    expect((await owner.post(url(), { name: 'Zu viel' })).status).toBe(422);
    const vcf = 'BEGIN:VCARD\nFN:Zu viel\nEND:VCARD';
    expect((await owner.post(`${url()}/import`, { vcf })).status).toBe(422);
  });
});

describe('Verknüpfte Seite', () => {
  it('nur sichtbare Seiten, und nur solange sie sichtbar sind', async () => {
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Steckbrief' })).body;
    const hidden = (await other.post(`/api/workspaces/${ws}/pages`, { title: 'Geheim' })).body;
    const { id } = await add({ name: 'Alex', pageId: page.id });
    expect((await list())[0]!.page).toMatchObject({ id: page.id, title: 'Steckbrief' });
    expect((await owner.patch(`/api/contacts/${id}`, { pageId: hidden.id })).status).toBe(404);
    expect((await owner.del(`/api/pages/${page.id}`)).status).toBeLessThan(300);
    expect((await list())[0]!.page).toBeNull();
  });
});

describe('vCard', () => {
  const card = (name: string, ...more: string[]) =>
    ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`, ...more, 'END:VCARD', ''].join('\r\n');

  it('zeigt Doppelte statt sie anzulegen, auf Wunsch kommen sie doch dazu', async () => {
    const alex = await add({ name: 'Alex Beispiel' });
    const vcf =
      card('Alex Beispiel') +
      card('Mia Müller', 'TEL;TYPE=CELL:0171 1234567', 'BDAY:2010-03-05') +
      card('Mia', 'TEL:+49 171 1234567');
    const preview = await load({ vcf, dryRun: true });
    expect(preview.created).toBe(0);
    expect(preview.entries).toMatchObject([
      { index: 0, name: 'Alex Beispiel', duplicate: { id: alex.id, name: 'Alex Beispiel' } },
      { index: 1, phone: '0171 1234567', birthday: '2010-03-05', duplicate: null },
      { index: 2, duplicate: { id: null, name: 'Mia Müller' } },
    ]);
    expect(await list()).toHaveLength(1);

    expect((await load({ vcf })).created).toBe(1);
    expect((await load({ vcf })).created).toBe(0);
    expect((await load({ vcf, only: [0, 99] })).created).toBe(1);
    expect((await list()).map((c) => c.name).sort()).toEqual([
      'Alex Beispiel',
      'Alex Beispiel',
      'Mia Müller',
    ]);
  });

  it('lehnt Leeres und zu Großes ab', async () => {
    expect((await owner.post(`${url()}/import`, { vcf: 'kein Kontakt' })).status).toBe(400);
    expect((await owner.post(`${url()}/import`, { vcf: 'x'.repeat(2_000_001) })).status).toBe(422);
    const many = 'BEGIN:VCARD\nFN:A\nEND:VCARD\n'.repeat(MAX_CONTACTS + 1);
    expect((await owner.post(`${url()}/import`, { vcf: many, dryRun: true })).status).toBe(422);
  });

  it('Export enthält nur eigene Kontakte, ohne Geschenkideen', async () => {
    const { id } = await add({
      name: 'Alex Beispiel',
      birthday: '--02-29',
      gifts: [{ id: 'a', text: 'Überraschung', done: false }],
    });
    await add({ name: 'Kim' });
    await add({ name: 'Fremd' }, other);
    const res = await owner.get(`${url()}/export`);
    expect(res.headers['content-type']).toContain('text/vcard');
    expect(res.headers['content-disposition']).toContain('.vcf');
    expect(res.body).toContain('FN:Alex Beispiel');
    expect(res.body).toContain('FN:Kim');
    expect(res.body).not.toMatch(/Fremd|Überraschung/);
    const one = await owner.get(`${url()}/export?contact=${id}`);
    expect(one.body).not.toContain('Kim');
    expect((await other.get(`${url()}/export?contact=${id}`)).status).toBe(404);
  });
});

describe('Rechte', () => {
  it('niemand sonst sieht oder ändert Kontakte, auch nicht im selben Workspace', async () => {
    const mine = await add({ name: 'Privat', birthday: '2010-03-05' }, other);
    expect(await list()).toEqual([]);
    expect((await owner.get(`${url()}/birthdays`)).body).toEqual([]);
    expect((await owner.get(`/api/contacts/${mine.id}`)).status).toBe(404);
    expect((await owner.patch(`/api/contacts/${mine.id}`, { name: 'X' })).status).toBe(404);
    expect((await owner.del(`/api/contacts/${mine.id}`)).status).toBe(404);
    // Der fremde Kontakt verrät sich auch beim Import nicht
    const vcf = 'BEGIN:VCARD\nFN:Privat\nEND:VCARD';
    expect((await load({ vcf, dryRun: true })).entries[0]!.duplicate).toBeNull();
    expect((await list(other))[0]!.name).toBe('Privat');
  });

  it('Gäste, fremde Workspaces und Unangemeldete bleiben draußen', async () => {
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Geteilt' })).body;
    const link = (await owner.post(`/api/pages/${page.id}/share-links`, { level: 'edit' })).body;
    const guest = new Client(app);
    await guest.post(`/api/share/${link.url.split('/share/')[1]}/join`, { name: 'Gast' });
    const { id } = await add({ name: 'Alex' });
    for (const path of [url(), `${url()}/birthdays`, `${url()}/export`, `/api/contacts/${id}`])
      expect((await guest.get(path)).status, path).toBe(404);
    expect((await guest.post(url(), { name: 'X' })).status).toBe(404);
    const none = '00000000-0000-4000-8000-000000000000';
    expect((await owner.get(`/api/workspaces/${none}/contacts`)).status).toBe(404);
    expect((await new Client(app).get(`/api/contacts/${id}`)).status).toBe(401);
  });
});
