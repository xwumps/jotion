import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  inferColumn,
  notionRelationIds,
  parseDate,
  parseDateRange,
  parseNumber,
  statusGroup,
  zipEntryName,
} from '../src/transfer/transfer.service';
import { parseCsv, toCsv } from '../src/transfer/csv';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Phase 12: Import (Markdown, CSV, Notion-ZIP) und Export (Markdown, HTML, CSV). */
let app: NestFastifyApplication;
let owner: Client;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function multipart(data: Buffer, filename: string) {
  const boundary = '----jotionimport';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function importFile(c: Client, data: Buffer, name: string, query = 'scope=TEAM') {
  const m = multipart(data, name);
  const res = await app.inject({
    method: 'POST',
    url: `/api/workspaces/${ws}/import?${query}`,
    headers: { ...m.headers, cookie: c.cookie! },
    payload: m.body,
  });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

const content = async (id: string) =>
  JSON.stringify((await owner.get(`/api/pages/${id}/content`)).body.doc);

describe('Hilfsfunktionen', () => {
  it('CSV mit Anführungszeichen, Zeilenumbrüchen, Semikolon und BOM', () => {
    expect(parseCsv('﻿a,b\n"x, y","mit ""Zitat""\nund Umbruch"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'mit "Zitat"\nund Umbruch'],
    ]);
    expect(parseCsv('Name;Preis\nBrot;2,50\n')).toEqual([
      ['Name', 'Preis'],
      ['Brot', '2,50'],
    ]);
    expect(parseCsv(toCsv([['a"b', 'c\nd']]))).toEqual([['a"b', 'c\nd']]);
  });

  it('Gruppen von Notion-Status', () => {
    expect(statusGroup('Not Started')).toBe('todo');
    expect(statusGroup('In progress')).toBe('in_progress');
    expect(statusGroup('In Bearbeitung')).toBe('in_progress');
    expect(statusGroup('Submitted')).toBe('complete');
    expect(statusGroup('Erledigt')).toBe('complete');
    expect(statusGroup('Irgendwas')).toBe('todo');
  });

  it('Relationszellen aus Notion', () => {
    const a = 'a'.repeat(32);
    const b = 'b'.repeat(32);
    expect(notionRelationIds(`Haus (https://www.notion.so/Haus-${a})`)).toEqual([a]);
    expect(
      notionRelationIds(
        `Haus, groß (https://www.notion.so/Haus-${a}?pvs=21), Garten (https://www.notion.so/${b})`,
      ),
    ).toEqual([a, b]);
    expect(notionRelationIds(`Haus%20${a}.md, Garten%20${b}.md`)).toEqual([a, b]);
    expect(notionRelationIds('https://example.com')).toBeNull();
    expect(notionRelationIds('Einfach Text')).toBeNull();
    expect(notionRelationIds(`Haus (https://www.notion.so/Haus-${a}) https://x.de`)).toBeNull();
  });

  it('Zahlen wie im Notion-Export: Währung, Prozent, Tausender, deutsch', () => {
    expect(parseNumber('42')).toEqual({ value: 42, format: null });
    expect(parseNumber('-3,5')).toEqual({ value: -3.5, format: null });
    expect(parseNumber('1,234')).toEqual({ value: 1234, format: null });
    expect(parseNumber('1,234,567.89')).toEqual({ value: 1234567.89, format: null });
    expect(parseNumber('1.234,56')).toEqual({ value: 1234.56, format: null });
    expect(parseNumber('1.234.567')).toEqual({ value: 1234567, format: null });
    expect(parseNumber('$1,234.50')).toEqual({ value: 1234.5, format: 'dollar' });
    expect(parseNumber('-$20')).toEqual({ value: -20, format: 'dollar' });
    expect(parseNumber('1.234,56 €')).toEqual({ value: 1234.56, format: 'euro' });
    expect(parseNumber('€12.00')).toEqual({ value: 12, format: 'euro' });
    expect(parseNumber('12%')).toEqual({ value: 12, format: 'percent' });
    expect(parseNumber('12,5 %')).toEqual({ value: 12.5, format: 'percent' });
    // Text bleibt Text
    for (const t of ['01234', '+49 170 123', '1.2.3', 'abc', '12,', '5 Stück', '1,23,4'])
      expect(parseNumber(t), t).toBeNull();
    expect(inferColumn(['$5.00', '$1,200.00', ''])).toBe('number');
    expect(inferColumn(['01234', '20095'])).not.toBe('number');
  });

  it('Zeitraum aus Notion mit Ende', () => {
    expect(parseDateRange('November 9, 2026 → November 12, 2026')).toEqual({
      start: '2026-11-09',
      end: '2026-11-12',
      hasTime: false,
    });
    expect(parseDateRange('9. November 2026')).toEqual({
      start: '2026-11-09',
      end: null,
      hasTime: false,
    });
  });

  it('Spaltentypen und Datumsformate', () => {
    expect(inferColumn(['1', '2,5', ''])).toBe('number');
    expect(inferColumn(['Yes', 'No', ''])).toBe('checkbox');
    expect(inferColumn(['2026-11-09', '12.11.2026'])).toBe('date');
    expect(inferColumn(['https://a.de', 'https://b.de'])).toBe('url');
    expect(inferColumn(['Mathe', 'Deutsch', 'Mathe'])).toBe('select');
    expect(inferColumn(['A, B', 'B', 'A, C'])).toBe('multi_select');
    expect(
      inferColumn([
        'ein langer Text',
        'noch einer',
        'und der dritte',
        'vier',
        'fünf',
        'sechs',
        'sieben',
        'acht',
        'neun',
      ]),
    ).toBe('text');
    expect(parseDate('November 9, 2026')).toEqual({ start: '2026-11-09', hasTime: false });
    expect(parseDate('November 9, 2026 3:30 PM')).toEqual({
      start: '2026-11-09T15:30:00.000Z',
      hasTime: true,
    });
    expect(parseDate('09.11.2026')).toEqual({ start: '2026-11-09', hasTime: false });
    expect(parseDate('27. November 2026')).toEqual({ start: '2026-11-27', hasTime: false });
    expect(parseDate('3. März 2026')).toEqual({ start: '2026-03-03', hasTime: false });
    expect(parseDate('9. Dezember 2026 15:30')).toEqual({
      start: '2026-12-09T15:30:00.000Z',
      hasTime: true,
    });
    expect(parseDate('9. Foo 2026')).toBeNull();
    // Uhrzeiten ohne Zone gelten als Ortszeit (Notion exportiert Ortszeit), auch über die Umstellung
    expect(parseDate('December 13, 2026 10:30 AM', 'Europe/Berlin')?.start).toBe(
      '2026-12-13T09:30:00.000Z',
    );
    expect(parseDate('July 1, 2026 10:30 AM', 'Europe/Berlin')?.start).toBe(
      '2026-07-01T08:30:00.000Z',
    );
    expect(parseDate('13.12.2026 10:30', 'America/New_York')?.start).toBe(
      '2026-12-13T15:30:00.000Z',
    );
    // Ein Zusatz "(GMT+1)" oder ein ISO-Versatz hat Vorrang vor der Ortszeit
    expect(parseDate('December 13, 2026 10:30 AM (GMT+1)', 'UTC')?.start).toBe(
      '2026-12-13T09:30:00.000Z',
    );
    expect(parseDate('2026-12-13T10:30:00.000Z', 'Europe/Berlin')?.start).toBe(
      '2026-12-13T10:30:00.000Z',
    );
    expect(parseDate('2026-12-13 10:30', 'Europe/Berlin')?.start).toBe('2026-12-13T09:30:00.000Z');
    expect(inferColumn(['8. Dezember 2026', '5. November 2026'])).toBe('date');
  });
});

describe('Import', () => {
  it('Markdown-Datei wird zur Seite, Titel aus der ersten Überschrift', async () => {
    const r = await importFile(
      owner,
      Buffer.from('# Rezept\n\n- [ ] Mehl\n- [x] Eier\n\n**Backen** bei 180 Grad'),
      'rezept.md',
    );
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ pages: 1, databases: 0 });
    const page = (await owner.get(`/api/pages/${r.body.rootIds[0]}`)).body;
    expect(page.title).toBe('Rezept');
    const c = await content(page.id);
    expect(c).toContain('taskItem');
    expect(c).toContain('Backen');
  });

  it('Notion-Markdown: Callout, Toggle und Formeln werden echte Blöcke', async () => {
    const md = [
      '# Lernzettel',
      '',
      '<aside>',
      '📌 Wichtig für die Prüfung',
      '',
      '</aside>',
      '',
      '<details>',
      '<summary>Lösung</summary>',
      '',
      'Antwort steht hier',
      '',
      '</details>',
      '',
      '$$',
      'a^2 + b^2 = c^2',
      '$$',
    ].join('\n');
    const r = await importFile(owner, Buffer.from(md), 'Lernzettel.md');
    expect(r.status).toBe(201);
    const c = await content(r.body.rootIds[0]);
    expect(c).toContain('"type":"callout"');
    expect(c).toContain('📌');
    expect(c).toContain('"type":"details"');
    expect(c).toContain('"type":"mathBlock"');
    expect(c).not.toContain('<aside>');
  });

  it('CSV wird zur Datenbank mit erkannten Spaltentypen', async () => {
    const csv =
      'Aufgabe,Fällig,Erledigt,Fach,Punkte\nVokabeln,2026-11-10,Yes,Englisch,3\nReferat,12.11.2026,No,Deutsch,5\nKlausur,2026-11-20,No,Englisch,\n';
    const r = await importFile(owner, Buffer.from(csv), 'Hausaufgaben.csv');
    expect(r.body).toMatchObject({ databases: 1, rows: 3 });
    const id = r.body.rootIds[0];
    const db = (await owner.get(`/api/databases/${id}`)).body;
    expect(db.title).toBe('Hausaufgaben');
    const types = Object.fromEntries(
      db.properties.map((p: { name: string; type: string }) => [p.name, p.type]),
    );
    expect(types).toEqual({
      Aufgabe: 'title',
      Fällig: 'date',
      Erledigt: 'checkbox',
      Fach: 'select',
      Punkte: 'number',
    });
    const rows = (await owner.post(`/api/databases/${id}/query`, {})).body.rows;
    const prop = (n: string) => db.properties.find((p: { name: string }) => p.name === n).id;
    const ref = rows.find((x: { title: string }) => x.title === 'Referat');
    expect(ref.values[prop('Fällig')]).toMatchObject({ start: '2026-11-12', hasTime: false });
    expect(ref.values[prop('Punkte')]).toBe(5);
    expect(ref.values[prop('Erledigt')] ?? false).toBe(false);
    const vok = rows.find((x: { title: string }) => x.title === 'Vokabeln');
    expect(vok.values[prop('Erledigt')]).toBe(true);
  });

  it('CSV aus Notion: Dollar-Spalte mit Format, Zeitraum mit Ende, Postleitzahl als Text', async () => {
    const csv = [
      'Name,Preis,Zeitraum,PLZ',
      'Zelt,"$1,200.00","November 9, 2026",01234',
      'Kocher,$45.50,"November 9, 2026 → November 12, 2026",20095',
    ].join('\n');
    const r = await importFile(owner, Buffer.from(csv), 'Ausruestung.csv');
    expect(r.status).toBe(201);
    const db = (await owner.get(`/api/databases/${r.body.rootIds[0]}`)).body as {
      properties: { id: string; name: string; type: string; config: { format?: string } }[];
    };
    const prop = (n: string) => db.properties.find((p) => p.name === n)!;
    expect(prop('Preis')).toMatchObject({ type: 'number', config: { format: 'dollar' } });
    expect(prop('PLZ').type).not.toBe('number');
    const rows = (await owner.post(`/api/databases/${r.body.rootIds[0]}/query`, {})).body.rows as {
      title: string;
      values: Record<string, unknown>;
    }[];
    const zelt = rows.find((x) => x.title === 'Zelt')!;
    const kocher = rows.find((x) => x.title === 'Kocher')!;
    expect(zelt.values[prop('Preis').id]).toBe(1200);
    expect(kocher.values[prop('Zeitraum').id]).toMatchObject({
      start: '2026-11-09',
      end: '2026-11-12',
    });
  });

  it('Spalten mit Namen von Mitgliedern werden Personen', async () => {
    const csv =
      'Name,Zuständig,Notiz\nA,Olivia Owner,Olivia Owner\nB,OWNER@test.local,etwas\nC,,\n';
    const r = await importFile(owner, Buffer.from(csv), 'Aufgaben.csv');
    const dbId = r.body.rootIds[0];
    const db = (await owner.get(`/api/databases/${dbId}`)).body as {
      properties: { id: string; name: string; type: string }[];
    };
    const who = db.properties.find((p) => p.name === 'Zuständig')!;
    expect(who.type).toBe('person');
    expect(db.properties.find((p) => p.name === 'Notiz')!.type).not.toBe('person');
    const me = (await owner.get('/api/auth/me')).body.user as { id: string };
    const rows = (await owner.post(`/api/databases/${dbId}/query`, {})).body.rows as {
      title: string;
      values: Record<string, unknown>;
    }[];
    const byTitle = (t: string) => rows.find((x) => x.title === t)!.values[who.id];
    expect(byTitle('A')).toEqual([me.id]);
    expect(byTitle('B')).toEqual([me.id]);
    expect(byTitle('C')).toBeUndefined();
  });

  it('ZIP ohne UTF-8-Kennzeichen: Umlaute in Dateinamen, Anhänge werden gefunden', async () => {
    expect(zipEntryName(Buffer.from('Klären/Fuß.png').toString('latin1'))).toBe('Klären/Fuß.png');
    expect(zipEntryName('Kla\u0308ren')).toBe('Klären');
    expect(zipEntryName('Caf\u00e9.md')).toBe('Café.md');
    const zip = Buffer.from(
      zipSync({
        'Liste.csv': strToU8('Name,Anhang\nA,Liste/K%C3%A4se/foto.png\n'),
        'Liste/Käse/foto.png': PNG,
      }),
    );
    // Kennzeichen "Dateiname ist UTF-8" (Bit 11) in allen Kopfzeilen löschen, wie bei vielen Packern
    for (let i = 0; i < zip.length - 4; i++) {
      const sig = zip.readUInt32LE(i);
      if (sig === 0x04034b50) zip.writeUInt16LE(zip.readUInt16LE(i + 6) & ~0x0800, i + 6);
      if (sig === 0x02014b50) zip.writeUInt16LE(zip.readUInt16LE(i + 8) & ~0x0800, i + 8);
    }
    const r = await importFile(owner, zip, 'export.zip');
    expect(r.status).toBe(201);
    const db = (await owner.get(`/api/databases/${r.body.rootIds[0]}`)).body as {
      properties: { name: string; type: string }[];
    };
    expect(db.properties.find((p) => p.name === 'Anhang')!.type).toBe('files');
  });

  it('Notion-HTML-Export wird mit klarem Hinweis abgelehnt', async () => {
    const zip = zipSync({
      'Export/Seite 0123456789abcdef0123456789abcdef.html': strToU8('<html><body>x</body></html>'),
      'Export/Liste 0123456789abcdef0123456789abcde0.csv': strToU8('Name\nA\n'),
    });
    const res = await importFile(owner, Buffer.from(zip), 'Export.zip');
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain('Markdown & CSV');
  });

  it('Notion-Export: Seitenbaum, Datenbank mit Zeilenseiten, Bilder, Links zwischen Seiten', async () => {
    const id = (n: number) => String(n).repeat(32).slice(0, 32);
    const zip = zipSync({
      'Export-abc': {
        [`Schule ${id(1)}.md`]: strToU8(
          `# Schule\n\nSiehe [Stundenplan](Schule%20${id(1)}/Stundenplan%20${id(2)}.md).\n\n![Logo](Schule%20${id(1)}/logo.png)\n`,
        ),
        [`Schule ${id(1)}`]: {
          [`Stundenplan ${id(2)}.md`]: strToU8('# Stundenplan\n\nMontag: Mathe'),
          'logo.png': PNG,
          [`Aufgaben ${id(3)}.csv`]: strToU8('Name,Status\nVokabeln,Done\n'),
          [`Aufgaben ${id(3)}_all.csv`]: strToU8(
            'Name,Status\nVokabeln,Done\nReferat,Not started\n',
          ),
          [`Aufgaben ${id(3)}`]: {
            [`Vokabeln ${id(4)}.md`]: strToU8('# Vokabeln\n\nStatus: Done\n\nUnit 3 bis Seite 40'),
          },
        },
      },
    });
    const r = await importFile(owner, Buffer.from(zip), 'Export.zip');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ pages: 2, databases: 1, rows: 2, images: 1 });
    const root = r.body.rootIds[0];
    expect((await owner.get(`/api/pages/${root}`)).body.title).toBe('Schule');
    const children = (await owner.get(`/api/pages/${root}/children`)).body as {
      id: string;
      title: string;
    }[];
    expect(children.map((c) => c.title).sort()).toEqual(['Aufgaben', 'Stundenplan']);
    const plan = children.find((c) => c.title === 'Stundenplan')!;
    const c = await content(root);
    // Link auf die importierte Seite, Bild hochgeladen, Datenbank als Unterseiten-Block
    expect(c).toContain(`/w/${ws}/p/${plan.id}`);
    expect(c).toMatch(/\/api\/files\/[0-9a-f-]{36}/);
    expect(c).toContain(children.find((x) => x.title === 'Aufgaben')!.id);
    const db = children.find((x) => x.title === 'Aufgaben')!;
    const rows = (await owner.post(`/api/databases/${db.id}/query`, {})).body.rows as {
      id: string;
      title: string;
    }[];
    expect(rows.map((x) => x.title).sort()).toEqual(['Referat', 'Vokabeln']);
    // Notion-Status wird ein Status mit Gruppen statt einer einfachen Auswahl
    const status = (await owner.get(`/api/databases/${db.id}`)).body.properties.find(
      (p: { name: string }) => p.name === 'Status',
    );
    expect(status.type).toBe('status');
    expect(
      Object.fromEntries(
        status.config.options.map((o: { name: string; group: string }) => [o.name, o.group]),
      ),
    ).toEqual({ Done: 'complete', 'In Progress': 'in_progress', 'Not started': 'todo' });
    const vok = rows.find((x) => x.title === 'Vokabeln')!;
    const vc = await content(vok.id);
    expect(vc).toContain('Unit 3 bis Seite 40');
    expect(vc).not.toContain('Status: Done');
  });

  it('Notion-Relationen zwischen Datenbanken und auf die eigene Datenbank', async () => {
    const id = (c: string) => c.repeat(32);
    const link = (title: string, i: string) =>
      `${title} (https://www.notion.so/${title.replace(/ /g, '-')}-${id(i)}?pvs=21)`;
    const zip = zipSync({
      [`Projekte ${id('a')}.csv`]: strToU8('Name,Ort\nHaus,Berlin\nGarten,Hamburg\n'),
      [`Projekte ${id('a')}`]: {
        [`Haus ${id('1')}.md`]: strToU8('# Haus\n\nOrt: Berlin'),
        [`Garten ${id('2')}.md`]: strToU8('# Garten\n\nOrt: Hamburg'),
      },
      [`Aufgaben ${id('b')}.csv`]: strToU8(
        `Name,Projekt,Parent item,Sub-items,Notiz\n` +
          `Streichen,"${link('Haus', '1')}",,"${link('Pinsel kaufen', '4')}",https://example.com\n` +
          `Pinsel kaufen,"${link('Haus', '1')}, ${link('Garten', '2')}","${link('Streichen', '3')}",,\n`,
      ),
      [`Aufgaben ${id('b')}`]: {
        [`Streichen ${id('3')}.md`]: strToU8('# Streichen'),
        [`Pinsel kaufen ${id('4')}.md`]: strToU8('# Pinsel kaufen'),
      },
    });
    const r = await importFile(owner, Buffer.from(zip), 'Export.zip');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ databases: 2, rows: 4 });
    const dbs = await Promise.all(
      (r.body.rootIds as string[]).map(async (x) => (await owner.get(`/api/databases/${x}`)).body),
    );
    const projekte = dbs.find((d) => d.title === 'Projekte')!;
    const aufgaben = dbs.find((d) => d.title === 'Aufgaben')!;
    const prop = (name: string) =>
      aufgaben.properties.find((p: { name: string }) => p.name === name) as {
        id: string;
        type: string;
        config: { targetDatabaseId: string; limit: string; twoWay?: boolean };
      };
    expect(prop('Projekt')).toMatchObject({
      type: 'relation',
      config: { targetDatabaseId: projekte.id, limit: 'many' },
    });
    // Notion-Unterelemente: eine zweiseitige Selbst-Relation, Tabelle zeigt sie verschachtelt
    expect(prop('Parent item')).toMatchObject({
      type: 'relation',
      config: { targetDatabaseId: aufgaben.id, limit: 'one', twoWay: true },
    });
    expect(prop('Sub-items')).toMatchObject({ type: 'relation' });
    expect(
      aufgaben.properties.filter((p: { name: string }) => p.name === 'Sub-items'),
    ).toHaveLength(1);
    expect(aufgaben.views[0].config.subItems).toEqual({ propertyId: prop('Parent item').id });
    // Normale Links bleiben Text bzw. URL, nur Notion-Verweise werden Relationen
    expect(prop('Notiz').type).not.toBe('relation');
    const rows = (await owner.post(`/api/databases/${aufgaben.id}/query`, {})).body.rows as {
      id: string;
      title: string;
      values: Record<string, unknown>;
    }[];
    const prows = (await owner.post(`/api/databases/${projekte.id}/query`, {})).body.rows as {
      id: string;
      title: string;
    }[];
    const pid = (t: string) => prows.find((x) => x.title === t)!.id;
    const pinsel = rows.find((x) => x.title === 'Pinsel kaufen')!;
    const streichen = rows.find((x) => x.title === 'Streichen')!;
    expect(pinsel.values[prop('Projekt').id]).toEqual(
      expect.arrayContaining([pid('Haus'), pid('Garten')]),
    );
    expect(streichen.values[prop('Projekt').id]).toEqual([pid('Haus')]);
    expect(pinsel.values[prop('Parent item').id]).toEqual([streichen.id]);
  });

  it('Flacher Notion-Export (eine Seite, alle Dateien ohne Ordner) ergibt denselben Baum', async () => {
    const id = (n: number) => String(n).repeat(32).slice(0, 32);
    const BOM = '\uFEFF';
    const zip = zipSync({
      [`Planer ${id(1)}.md`]: strToU8(
        `# Planer\n\n[Aufgaben ](Aufgaben%20${id(2)}.csv)\n\n---\n\n[Termine](Termine%20${id(3)}.csv)`,
      ),
      [`Aufgaben ${id(2)}.csv`]: strToU8(`${BOM}Name,Status\nVortrag,Offen\n`),
      [`Aufgaben ${id(2)}_all.csv`]: strToU8(`${BOM}Name,Fach,Status\nVortrag,Ethik,Offen\n`),
      [`Termine ${id(3)}.csv`]: strToU8(`${BOM}Fach,Art\nMathe,Test\nKunst,Arbeit\n`),
      [`Termine ${id(3)}_all.csv`]: strToU8(
        `${BOM}Fach,Art,Datum\nMathe,Test,3. Dezember 2026\nKunst,Arbeit,4. Dezember 2026\n`,
      ),
      [`Vortrag ${id(4)}.md`]: strToU8('# Vortrag\n\nFach: Ethik\nStatus: Offen'),
      [`Mathe ${id(5)}.md`]: strToU8(
        '# Mathe\n\nArt: Test\nDatum: 3. Dezember 2026\n\n- Ableitungen',
      ),
      [`Kunst ${id(6)}.md`]: strToU8('# Kunst\n\nArt: Arbeit\nDatum: 4. Dezember 2026'),
    });
    const r = await importFile(owner, Buffer.from(zip), 'ExportBlock.zip');
    expect(r.body).toMatchObject({ pages: 1, databases: 2, rows: 3, warnings: [] });
    expect(r.body.rootIds).toHaveLength(1);
    const root = r.body.rootIds[0];
    // In der Seitenleiste nur die Datenbanken unter der Seite, keine Zeilenseiten
    const kids = (await owner.get(`/api/pages/${root}/children`)).body as { title: string }[];
    expect(kids.map((k) => k.title).sort()).toEqual(['Aufgaben', 'Termine']);
    const doc = (await owner.get(`/api/pages/${root}/content`)).body.doc as {
      content: { type: string; attrs?: { databaseId?: string } }[];
    };
    expect(doc.content.map((n) => n.type)).toEqual(['database', 'horizontalRule', 'database']);
    // Alle Spalten aus _all.csv, Zeilenseite mit Inhalt
    const termine = (await owner.get(`/api/databases/${doc.content[2]!.attrs!.databaseId}`)).body;
    expect(termine.properties.map((p: { name: string }) => p.name)).toEqual([
      'Fach',
      'Art',
      'Datum',
    ]);
    const rows = (await owner.post(`/api/databases/${termine.id}/query`, {})).body.rows as {
      id: string;
      title: string;
    }[];
    const mathe = rows.find((row) => row.title === 'Mathe')!;
    const content = (await owner.get(`/api/pages/${mathe.id}/content`)).body.doc;
    expect(JSON.stringify(content)).toContain('Ableitungen');
    // Spaltenfolge wie in der Notion-Ansicht, Status zusätzlich als Board
    const aufgaben = (await owner.get(`/api/databases/${doc.content[0]!.attrs!.databaseId}`)).body;
    const props = aufgaben.properties as { id: string; name: string; type: string }[];
    expect(props.map((p) => p.name)).toEqual(['Name', 'Status', 'Fach']);
    const status = props.find((p) => p.name === 'Status')!;
    expect(status.type).toBe('status');
    // Fehlende Status-Gruppen ergänzt, wie bei Notion
    const opts = (status as unknown as { config: { options: { name: string; group: string }[] } })
      .config.options;
    expect(opts.map((o) => [o.name, o.group])).toEqual([
      ['Offen', 'todo'],
      ['In Arbeit', 'in_progress'],
      ['Erledigt', 'complete'],
    ]);
    const board = (
      aufgaben.views as { type: string; config: { groupBy?: { propertyId: string } } }[]
    ).find((v) => v.type === 'board');
    expect(board?.config.groupBy?.propertyId).toBe(status.id);
  });

  it('Notion-Seite mit zwei Inline-Datenbanken: eingebettet, Datenbanken unter der Seite in der Seitenleiste', async () => {
    const id = (n: number) => String(n).repeat(32).slice(0, 32);
    const BOM = '﻿';
    const long = 'Lange Aufgabe mit sehr vielen Wörtern im Titel, damit gekürzt wird';
    const short = 'Lange Aufgabe mit sehr vielen Wörtern im Titel, dam';
    const enc = (s: string) => encodeURI(s);
    const zip = zipSync({
      [`Schulplaner ${id(1)}.md`]: strToU8(
        `# Schulplaner\n\n[Aufgaben ](Schulplaner/Aufgaben%20${id(2)}.csv)\n\n---\n\n[Termine](Schulplaner/Termine%20${id(3)}.csv)`,
      ),
      Schulplaner: {
        [`Aufgaben ${id(2)}.csv`]: strToU8(`${BOM}Aufgabenname,Status\nLesen,Erledigt\n`),
        [`Aufgaben ${id(2)}_all.csv`]: strToU8(
          `${BOM}Aufgabenname,Anhang,Fach,Fällig,Status\n` +
            `"${long}","${enc(`Schulplaner/Aufgaben/${short}/notiz.txt`)}",Mathe,27. November 2026,Offen\n` +
            'Lesen,,Deutsch,30. November 2026,Erledigt\n' +
            'Vokabeln,,Englisch,2. Dezember 2026,Erledigt\n',
        ),
        Aufgaben: {
          [`${short} ${id(4)}.md`]: strToU8(
            `# ${long}\n\nAnhang: ${enc(`${short}/notiz.txt`)}\nFach: Mathe\nFällig: 27. November 2026\nStatus: Offen\n\nSeite 12 bis 14`,
          ),
          [short]: { 'notiz.txt': strToU8('Notizen zur Aufgabe') },
        },
        [`Termine ${id(3)}.csv`]: strToU8(`${BOM}Fach,Datum\nMathe,3. Dezember 2026\n`),
        [`Termine ${id(3)}_all.csv`]: strToU8(
          `${BOM}Fach,Art,Datum,Infos\n` +
            'Englisch,Arbeit,11. November 2026,\n' +
            'Mathe,Test,3. Dezember 2026,\n' +
            'Englisch,Arbeit,16. Dezember 2026,\n',
        ),
        Termine: {
          // Absichtlich die spätere Arbeit zuerst: Zuordnung über die Eigenschaften, nicht die Reihenfolge
          [`Englisch ${id(5)}.md`]: strToU8(
            '# Englisch\n\nArt: Arbeit\nDatum: 16. Dezember 2026\n\nAnalyse schreiben',
          ),
          [`Englisch ${id(6)}.md`]: strToU8(
            '# Englisch\n\nArt: Arbeit\nDatum: 11. November 2026\n\nCharakterisierung\n\n- Hinweis: Personen',
          ),
        },
      },
    });
    const r = await importFile(owner, Buffer.from(zip), 'Export.zip');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ pages: 1, databases: 2, rows: 6, warnings: [] });
    const root = r.body.rootIds[0];

    // Seitenleiste: die Hauptseite, darunter wie in Notion die beiden Datenbanken (keine Zeilen)
    const sidebar = (await owner.get(`/api/workspaces/${ws}/sidebar`)).body;
    expect(sidebar.team).toEqual([
      expect.objectContaining({ id: root, title: 'Schulplaner', hasChildren: true }),
    ]);
    const kids = (await owner.get(`/api/pages/${root}/children`)).body as { title: string }[];
    expect(kids.map((k) => k.title).sort()).toEqual(['Aufgaben', 'Termine']);

    // Inhalt: Datenbank-Blöcke an den Stellen der Links, Trennlinie dazwischen
    const doc = (await owner.get(`/api/pages/${root}/content`)).body.doc as {
      content: { type: string; attrs?: { databaseId?: string } }[];
    };
    const types = doc.content.map((n) => n.type);
    expect(types).toEqual(['database', 'horizontalRule', 'database']);
    const [aufgabenId, termineId] = [
      doc.content[0]!.attrs!.databaseId!,
      doc.content[2]!.attrs!.databaseId!,
    ];

    type Db = {
      title: string;
      isInline: boolean;
      properties: { id: string; name: string; type: string }[];
      views: { type: string; config: { calendar?: { datePropertyId: string } } }[];
    };
    const aufgaben = (await owner.get(`/api/databases/${aufgabenId}`)).body as Db;
    expect(aufgaben).toMatchObject({ title: 'Aufgaben', isInline: true });
    expect(Object.fromEntries(aufgaben.properties.map((p) => [p.name, p.type]))).toEqual({
      Aufgabenname: 'title',
      Anhang: 'files',
      Fach: 'select',
      Fällig: 'date',
      Status: 'status',
    });
    const prop = (d: Db, n: string) => d.properties.find((p) => p.name === n)!.id;
    expect(aufgaben.views.map((v) => v.type)).toEqual(['table', 'calendar', 'board']);
    expect(aufgaben.views[1]!.config.calendar?.datePropertyId).toBe(prop(aufgaben, 'Fällig'));

    const rowsOf = async (dbId: string) =>
      (await owner.post(`/api/databases/${dbId}/query`, {})).body.rows as {
        id: string;
        title: string;
        values: Record<string, unknown>;
      }[];
    const aRows = await rowsOf(aufgabenId);
    expect(aRows.map((x) => x.title).sort()).toEqual([long, 'Lesen', 'Vokabeln'].sort());
    const longRow = aRows.find((x) => x.title === long)!;
    expect(longRow.values[prop(aufgaben, 'Fällig')]).toMatchObject({ start: '2026-11-27' });
    expect(longRow.values[prop(aufgaben, 'Anhang')]).toEqual([
      { type: 'file', fileId: expect.any(String), name: 'notiz.txt' },
    ]);
    const lc = await content(longRow.id);
    expect(lc).toContain('Seite 12 bis 14');
    expect(lc).not.toContain('Fällig');

    const termine = (await owner.get(`/api/databases/${termineId}`)).body as Db;
    expect(termine).toMatchObject({ title: 'Termine', isInline: true });
    expect(prop(termine, 'Datum')).toBeTruthy();
    expect(termine.properties.find((p) => p.name === 'Datum')!.type).toBe('date');
    expect(termine.properties.find((p) => p.name === 'Art')!.type).toBe('select');
    const tRows = await rowsOf(termineId);
    expect(tRows).toHaveLength(3);
    const englisch = (day: string) =>
      tRows.find(
        (x) =>
          x.title === 'Englisch' &&
          (x.values[prop(termine, 'Datum')] as { start: string }).start === day,
      )!;
    const nov = await content(englisch('2026-11-11').id);
    const dez = await content(englisch('2026-12-16').id);
    expect(nov).toContain('Charakterisierung');
    expect(nov).toContain('Hinweis: Personen');
    expect(nov).not.toContain('Analyse');
    expect(dez).toContain('Analyse schreiben');
    expect(dez).not.toContain('Charakterisierung');
  });

  it('Grenzen und Rechte: falscher Typ, kaputtes ZIP, fremder Workspace, nur lesend', async () => {
    expect((await importFile(owner, Buffer.from('x'), 'bild.exe')).status).toBe(415);
    expect((await importFile(owner, Buffer.from('kein zip'), 'a.zip')).status).toBe(422);
    const m = await addMember(app, owner, ws, 'm@test.local');
    const page = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Nur lesen', scope: 'TEAM' })
    ).body;
    await owner.put(`/api/pages/${page.id}/permissions`, { userId: m.userId, level: 'view' });
    const r = await importFile(m.client, Buffer.from('# X'), 'x.md', `parentId=${page.id}`);
    expect(r.status).toBe(403);
  });
});

describe('Export', () => {
  it('Zeile einer Datenbank: die Zeile selbst mit ihren Eigenschaften', async () => {
    const zip = zipSync({ 'Liste.csv': strToU8('Name,Menge\nÄpfel,3\nBirnen,5\n') });
    const imp = await importFile(owner, Buffer.from(zip), 'liste.zip');
    const rows = await owner.post(`/api/databases/${imp.body.rootIds[0]}/query`, {});
    const row = (rows.body.rows as { id: string; title: string }[]).find(
      (r) => r.title === 'Äpfel',
    )!;
    const res = await app.inject({
      method: 'GET',
      url: `/api/pages/${row.id}/export?format=markdown`,
      headers: { cookie: owner.cookie! },
    });
    const files = unzipSync(new Uint8Array(res.rawPayload));
    expect(Object.keys(files)).toEqual(['Äpfel.md']);
    expect(strFromU8(files['Äpfel.md']!)).toMatch(/^# Äpfel\n[\s\S]*Menge: 3/);
  });

  it('Seite mit Unterseite, Bild und Datenbank als Markdown-ZIP, Datenbank als CSV, HTML', async () => {
    const zip = zipSync({
      'Wiki.md': strToU8('# Wiki\n\nStart **hier**.\n\n![Bild](bild.png)'),
      'bild.png': PNG,
      Wiki: {
        'Kapitel.md': strToU8('# Kapitel\n\nInhalt'),
        'Liste.csv': strToU8('Name,Menge\nÄpfel,3\n'),
      },
    });
    const imp = await importFile(owner, Buffer.from(zip), 'wiki.zip');
    const root = imp.body.rootIds[0];
    const res = await app.inject({
      method: 'GET',
      url: `/api/pages/${root}/export?format=markdown`,
      headers: { cookie: owner.cookie! },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    const files = unzipSync(new Uint8Array(res.rawPayload));
    const names = Object.keys(files).sort();
    expect(names).toContain('Wiki.md');
    expect(names).toContain('Wiki/Kapitel.md');
    expect(names).toContain('Wiki/Liste.csv');
    expect(names.some((n) => /^_dateien\/[0-9a-f-]{36}\.png$/.test(n))).toBe(true);
    const md = strFromU8(files['Wiki.md']!);
    expect(md).toContain('# Wiki');
    expect(md).toContain('**hier**');
    expect(md).toContain('[Kapitel](Wiki/Kapitel.md)');
    expect(md).toMatch(/!\[Bild\]\(_dateien\/[0-9a-f-]{36}\.png\)/);
    expect(strFromU8(files['Wiki/Liste.csv']!)).toContain('Äpfel,3');

    const html = await app.inject({
      method: 'GET',
      url: `/api/pages/${root}/export?format=html`,
      headers: { cookie: owner.cookie! },
    });
    const hf = unzipSync(new Uint8Array(html.rawPayload));
    expect(strFromU8(hf['Wiki.html']!)).toContain('<strong>hier</strong>');

    const kids = (await owner.get(`/api/pages/${root}/children`)).body as {
      id: string;
      title: string;
    }[];
    const csv = await owner.get(
      `/api/databases/${kids.find((k) => k.title === 'Liste')!.id}/export.csv`,
    );
    expect(csv.status).toBe(200);
    expect(String(csv.body)).toContain('Name,Menge');
    expect(String(csv.headers['content-disposition'])).toContain('filename="Liste.csv"');
  });

  it('Dateien-Eigenschaften: Dateien liegen im Export bei und kommen beim Import zurück', async () => {
    const zip = zipSync({
      'Ablage.md': strToU8('# Ablage\n\n[Belege](Ablage/Belege.csv)'),
      Ablage: {
        'Belege.csv': strToU8(
          'Name,Anhang\nMiete,Belege/Miete/vertrag.pdf\nLeer,\nLink,https://example.com/a.pdf\n',
        ),
        Belege: { Miete: { 'vertrag.pdf': strToU8('%PDF-1.4 Test') } },
      },
    });
    const root = (await importFile(owner, Buffer.from(zip), 'ablage.zip')).body.rootIds[0];
    const res = await app.inject({
      method: 'GET',
      url: `/api/pages/${root}/export?format=markdown`,
      headers: { cookie: owner.cookie! },
    });
    const files = unzipSync(new Uint8Array(res.rawPayload));
    expect(strFromU8(files['Ablage/Belege/Miete/vertrag.pdf']!)).toBe('%PDF-1.4 Test');
    const csv = strFromU8(files['Ablage/Belege.csv']!);
    expect(csv).toContain('Miete,Belege/Miete/vertrag.pdf');
    expect(csv).toContain('Link,https://example.com/a.pdf');

    const again = await importFile(owner, Buffer.from(res.rawPayload), 'ablage.zip');
    expect(again.body.warnings).toEqual([]);
    const doc = (await owner.get(`/api/pages/${again.body.rootIds[0]}/content`)).body.doc as {
      content: { type: string; attrs?: { databaseId?: string } }[];
    };
    const dbId = doc.content.find((n) => n.type === 'database')!.attrs!.databaseId!;
    const db = (await owner.get(`/api/databases/${dbId}`)).body;
    const prop = db.properties.find((p: { name: string }) => p.name === 'Anhang');
    expect(prop.type).toBe('files');
    const rows = (await owner.post(`/api/databases/${dbId}/query`, {})).body.rows;
    const miete = rows.find((r: { title: string }) => r.title === 'Miete');
    expect(miete.values[prop.id]).toMatchObject([{ type: 'file', name: 'vertrag.pdf' }]);
    const link = rows.find((r: { title: string }) => r.title === 'Link');
    expect(link.values[prop.id]).toEqual([
      { type: 'external', url: 'https://example.com/a.pdf', name: 'a.pdf' },
    ]);
  });

  it('Eingebettete Datenbanken bleiben im Export an ihrer Stelle im Text', async () => {
    const zip = zipSync({
      'Schule.md': strToU8('# Schule\n\nVorher\n\n[Noten](Schule/Noten.csv)\n\nNachher'),
      Schule: { 'Noten.csv': strToU8('Name,Note\nMathe,2\n') },
    });
    const root = (await importFile(owner, Buffer.from(zip), 'schule.zip')).body.rootIds[0];
    const res = await app.inject({
      method: 'GET',
      url: `/api/pages/${root}/export?format=markdown`,
      headers: { cookie: owner.cookie! },
    });
    const files = unzipSync(new Uint8Array(res.rawPayload));
    expect(strFromU8(files['Schule.md']!)).toBe(
      '# Schule\n\nVorher\n\n[Noten](Schule/Noten.csv)\n\nNachher\n',
    );
    // Erneuter Import bettet die Datenbank wieder an derselben Stelle ein
    const again = await importFile(owner, Buffer.from(res.rawPayload), 'schule.zip');
    const doc = (await owner.get(`/api/pages/${again.body.rootIds[0]}/content`)).body.doc as {
      content: { type: string }[];
    };
    expect(doc.content.map((n) => n.type)).toEqual(['paragraph', 'database', 'paragraph']);
  });

  it('Zeilenseiten mit Inhalt landen im Export und kommen beim Import zurück', async () => {
    const zip = zipSync({
      'Wiki.md': strToU8('# Wiki\n\nStart'),
      Wiki: {
        'Liste.csv': strToU8('Name,Menge\nÄpfel,3\nBirnen,5\n'),
        Liste: { 'Äpfel.md': strToU8('# Äpfel\n\nMenge: 3\n\nRezept **Kuchen**') },
      },
    });
    const root = (await importFile(owner, Buffer.from(zip), 'wiki.zip')).body.rootIds[0];
    const res = await app.inject({
      method: 'GET',
      url: `/api/pages/${root}/export?format=markdown`,
      headers: { cookie: owner.cookie! },
    });
    const files = unzipSync(new Uint8Array(res.rawPayload));
    // nur Zeilen mit Inhalt bekommen eine eigene Datei
    expect(Object.keys(files).filter((n) => n.startsWith('Wiki/Liste/'))).toEqual([
      'Wiki/Liste/Äpfel.md',
    ]);
    expect(strFromU8(files['Wiki/Liste/Äpfel.md']!)).toBe(
      '# Äpfel\n\nMenge: 3\n\nRezept **Kuchen**\n',
    );

    const html = await app.inject({
      method: 'GET',
      url: `/api/pages/${root}/export?format=html`,
      headers: { cookie: owner.cookie! },
    });
    const hf = unzipSync(new Uint8Array(html.rawPayload));
    expect(strFromU8(hf['Wiki/Liste/Äpfel.html']!)).toContain(
      '<table class="properties"><tr><th>Menge</th><td>3</td></tr></table>',
    );
    // Datenbank wie bei Notion zusätzlich als HTML-Tabelle, Titel verlinken die Zeilenseiten
    const table = strFromU8(hf['Wiki/Liste.html']!);
    expect(table).toContain('<th><p>Name</p></th>\n<th><p>Menge</p></th>');
    expect(table).toContain('<a href="Liste/%C3%84pfel.html">Äpfel</a>');
    expect(table).toContain('<td><p>Birnen</p></td>\n<td><p>5</p></td>');
    expect(hf['Wiki/Liste.csv']).toBeDefined();
    expect(strFromU8(hf['Wiki.html']!)).toContain('<a href="Wiki/Liste.html">Liste</a>');

    const again = await importFile(owner, Buffer.from(res.rawPayload), 'wiki.zip');
    expect(again.body).toMatchObject({ databases: 1, rows: 2 });
    // Die Datenbank steht im exportierten Text als Link und wird darum inline eingebettet
    const doc = (await owner.get(`/api/pages/${again.body.rootIds[0]}/content`)).body.doc as {
      content: { type: string; attrs?: { databaseId?: string } }[];
    };
    const list = { id: doc.content.find((n) => n.type === 'database')!.attrs!.databaseId! };
    const rows = (await owner.post(`/api/databases/${list.id}/query`, {})).body.rows as {
      id: string;
      title: string;
    }[];
    const apple = rows.find((r) => r.title === 'Äpfel')!;
    expect(await content(apple.id)).toContain('Kuchen');
  });

  it('CSV-Export zeigt Personen, Metadaten, IDs und Formeln wie die Tabelle', async () => {
    const db = (await owner.post(`/api/workspaces/${ws}/databases`, { scope: 'TEAM', title: 'A' }))
      .body;
    const P = async (body: object) =>
      (await owner.post(`/api/databases/${db.id}/properties`, body)).body as { id: string };
    const num = await P({ name: 'Zahl', type: 'number' });
    const who = await P({ name: 'Wer', type: 'person' });
    await P({ name: 'Von', type: 'created_by' });
    await P({ name: 'ID', type: 'unique_id', config: { prefix: 'T' } });
    await P({ name: 'Groß', type: 'formula', config: { expression: 'prop("Zahl") > 1' } });
    await P({ name: 'Fertig', type: 'checkbox' });
    const target = (
      await owner.post(`/api/workspaces/${ws}/databases`, { scope: 'TEAM', title: 'B' })
    ).body;
    const b = (await owner.post(`/api/databases/${target.id}/rows`, { title: 'Ziel' })).body;
    const rel = await P({ name: 'Rel', type: 'relation', config: { targetDatabaseId: target.id } });
    const titleB = (target.properties as { id: string; type: string }[]).find(
      (p) => p.type === 'title',
    )!;
    await P({
      name: 'Liste',
      type: 'rollup',
      config: {
        relationPropertyId: rel.id,
        targetPropertyId: titleB.id,
        aggregation: 'show_original',
      },
    });
    const me = (await owner.get('/api/auth/me')).body.user as { id: string };
    await owner.post(`/api/databases/${db.id}/rows`, {
      title: 'Eins',
      values: { [num.id]: 3, [who.id]: [me.id], [rel.id]: [b.id] },
    });
    const csv = String((await owner.get(`/api/databases/${db.id}/export.csv`)).body);
    const [head, line] = parseCsv(csv.replace(/^\uFEFF/, ''));
    const cell = (name: string) => line![head!.indexOf(name)];
    expect(cell('Wer')).toBe('Olivia Owner');
    expect(cell('Von')).toBe('Olivia Owner');
    expect(cell('ID')).toBe('T-1');
    expect(cell('Groß')).toBe('Ja');
    expect(cell('Fertig')).toBe('Nein');
    expect(cell('Rel')).toBe('Ziel');
    expect(cell('Liste')).toBe('Ziel');
  });

  it('Export enthält nur sichtbare Unterseiten', async () => {
    const root = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Öffentlich', scope: 'TEAM' })
    ).body;
    const secret = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Geheim', parentId: root.id })
    ).body;
    const m = await addMember(app, owner, ws, 'm@test.local');
    await owner.put(`/api/pages/${secret.id}/permissions`, { userId: m.userId, level: 'none' });
    const res = await app.inject({
      method: 'GET',
      url: `/api/pages/${root.id}/export`,
      headers: { cookie: m.client.cookie! },
    });
    const names = Object.keys(unzipSync(new Uint8Array(res.rawPayload)));
    expect(names).toEqual(['Öffentlich.md']);
  });
});
