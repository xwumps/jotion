import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Obsidian-Vault: Import, Export und Rundreise. */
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

async function importZip(files: Record<string, string | Uint8Array>, workspace = ws) {
  const zip: Zippable = {};
  for (const [k, v] of Object.entries(files)) zip[k] = typeof v === 'string' ? strToU8(v) : v;
  const boundary = '----jotionvault';
  const res = await app.inject({
    method: 'POST',
    url: `/api/workspaces/${workspace}/import?scope=TEAM`,
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      cookie: owner.cookie!,
    },
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="Mein Vault.zip"\r\nContent-Type: application/zip\r\n\r\n`,
      ),
      Buffer.from(zipSync(zip)),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  });
  expect(res.statusCode, res.body).toBe(201);
  return JSON.parse(res.body) as { rootIds: string[]; warnings: string[]; pages: number };
}

async function exportZip(c: Client, url: string): Promise<Record<string, string>> {
  const res = await app.inject({ method: 'GET', url, headers: { cookie: c.cookie! } });
  expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(unzipSync(new Uint8Array(res.rawPayload))))
    out[k.normalize('NFC')] = strFromU8(v);
  return out;
}

interface Node {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: Node[];
}
const doc = async (id: string): Promise<Node[]> =>
  (await owner.get(`/api/pages/${id}/content`)).body.doc.content;
/** Seiten des Workspace nach Titel */
async function pages(
  workspace = ws,
): Promise<Map<string, { id: string; parentId: string | null }>> {
  const { nodes } = (await owner.get(`/api/workspaces/${workspace}/graph?rows=true`)).body as {
    nodes: { id: string; title: string; parent: number | null }[];
  };
  return new Map(
    nodes.map((n) => [
      n.title,
      { id: n.id, parentId: n.parent === null ? null : nodes[n.parent]!.id },
    ]),
  );
}

describe('Obsidian-Import', () => {
  it('Ordner, Verweise, Bilder, Frontmatter und Callouts', async () => {
    const res = await importZip({
      'Vault/.obsidian/app.json': '{}',
      'Vault/.obsidian/plugins/x/main.js': 'x',
      'Vault/.trash/Weg.md': 'gelöscht',
      'Vault/Start.md': [
        '---',
        'tags: [schule, "mathe/algebra"]',
        'icon: 📘',
        'created: 2024-03-01',
        'quelle: "[[Mathe|Heft]]"',
        '---',
        '# Start',
        'Zu [[mathe]], [[Fächer/Mathe|dem Fach]], [[Mathe#Zweiter Teil!]] und [[Fehlt]].',
        '![[skizze.png|300]]',
        '',
        '> [!tip] Merken',
        '> ==Wichtig==',
        '',
        '[Klassischer Link](F%C3%A4cher/Mathe.md) und [[Mathe#^wichtig|Block]]',
      ].join('\n'),
      'Vault/Fächer/Mathe.md': '# Eigene Überschrift\n\n## Zweiter Teil\n\nInhalt ^wichtig',
      'Vault/Projekte/Projekte.md': 'Ordnernotiz mit ![[Mathe]]',
      'Vault/Projekte/Alpha.md': 'A',
      'Vault/Bilder/skizze.png': PNG,
      'Vault/Bilder/lose.png': PNG,
      'Vault/Tafel.canvas': '{}',
    });
    expect(res.pages).toBe(5);
    expect(res.warnings).toEqual([
      '1 Canvas- oder Base-Dateien übersprungen',
      '1 Dateien ohne Verweis im Text übersprungen',
    ]);
    const p = await pages();
    expect([...p.keys()].sort()).toEqual(['Alpha', 'Fächer', 'Mathe', 'Projekte', 'Start']);
    expect(p.get('Mathe')!.parentId).toBe(p.get('Fächer')!.id);
    expect(p.get('Alpha')!.parentId).toBe(p.get('Projekte')!.id);
    const mathe = p.get('Mathe')!.id;

    const start = (await owner.get(`/api/pages/${p.get('Start')!.id}`)).body;
    expect(start.icon).toEqual({ type: 'emoji', value: '📘' });
    expect(start.createdAt).toBe('2024-03-01T00:00:00.000Z');
    const d = await doc(start.id);
    expect(d.map((n) => n.type)).toEqual([
      'paragraph',
      'details',
      'paragraph',
      'image',
      'callout',
      'paragraph',
    ]);
    expect(d[0]!.content![0]!.text).toBe('#schule #mathe/algebra');
    expect(JSON.stringify(d[1])).toContain('Heft');
    const target = await doc(mathe);
    expect(target.map((n) => n.type)).toEqual(['heading', 'heading', 'paragraph']);
    const links = d[2]!.content!;
    expect(links[1]!.attrs!.targetId).toBe(mathe);
    const href = (n: Node) => n.marks![0]!.attrs!.href;
    expect(href(links[3]!)).toBe(`/w/${ws}/p/${mathe}`);
    expect(href(links[5]!)).toBe(`/w/${ws}/p/${mathe}#${target[1]!.attrs!.id}`);
    expect(links[6]!.text).toBe(' und [[Fehlt]].');
    expect(d[3]!.attrs!.caption ?? '').toBe('');
    expect(href(d[5]!.content![0]!)).toBe(`/w/${ws}/p/${mathe}`);
    expect(href(d[5]!.content![2]!)).toBe(`/w/${ws}/p/${mathe}#${target[2]!.attrs!.id}`);
    // Verweise zählen als Rückverweise
    const back = (await owner.get(`/api/pages/${mathe}/backlinks`)).body;
    expect(back.map((b: { title: string }) => b.title).sort()).toEqual(['Projekte', 'Start']);
    // Ordner ohne Notiz zeigt seine Unterseiten
    expect(await doc(p.get('Fächer')!.id)).toMatchObject([
      { type: 'subpage', attrs: { pageId: mathe } },
    ]);
    expect((await doc(p.get('Projekte')!.id)).map((n) => n.type)).toEqual([
      'paragraph',
      'pageLink',
      'subpage',
    ]);
  });

  it('viele Notizen ganz oben kommen unter eine gemeinsame Seite, zweiter Import bleibt getrennt', async () => {
    const files = Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => [`Notiz ${i + 1}.md`, `Siehe [[Notiz ${i + 2}]]`]),
    );
    const res = await importZip(files);
    expect(res.rootIds).toHaveLength(1);
    const root = (await owner.get(`/api/pages/${res.rootIds[0]}`)).body;
    expect(root.title).toBe('Mein Vault');
    const kids = (await owner.get(`/api/pages/${root.id}/children`)).body;
    expect(kids.slice(0, 3).map((k: { title: string }) => k.title)).toEqual([
      'Notiz 1',
      'Notiz 2',
      'Notiz 3',
    ]);
  });
});

describe('Obsidian-Export', () => {
  const VAULT = {
    '.obsidian/app.json': '{}',
    'Start.md':
      'Zu [[Mathe|dem Fach]] und [[Mathe#Teil]] #schule\n\n![[skizze.png|Skizze]]\n\n[[brief.txt]]\n\n![[Bücher]]\n\n> [!warning] Achtung\n> Text\n\n> [!note]- Mehr\n> Innen',
    'Start/Mathe.md': '## Teil\n\nInhalt',
    'Start/Bücher.csv': 'Name,Status,Seiten\nFaust,Offen,120\nEmilia,Erledigt,80\n',
    'Start/Bücher/Faust.md': '---\nStatus: Offen\nSeiten: 120\n---\nZusammenfassung zu [[Emilia]]',
    'Start/Bücher/Neu.md': '---\nStatus: Offen\nSeiten: 7\n---\nIn Obsidian dazugekommen',
    'Dateien/skizze.png': PNG,
    'Dateien/brief.txt': 'Hallo',
  };

  it('Rundreise: Export und erneuter Import ergeben denselben Vault', async () => {
    await importZip(VAULT);
    const first = await exportZip(owner, `/api/workspaces/${ws}/export`);
    expect(Object.keys(first).sort()).toEqual(
      [
        '.obsidian/app.json',
        'Anhänge/brief.txt',
        'Anhänge/skizze.png',
        'Start.md',
        'Start/Bücher.csv',
        'Start/Bücher.md',
        'Start/Bücher/Emilia.md',
        'Start/Bücher/Faust.md',
        'Start/Bücher/Neu.md',
        'Start/Mathe.md',
      ].sort(),
    );
    const start = first['Start.md']!;
    for (const part of [
      '[[Mathe|dem Fach]]',
      '[[Mathe#Teil|',
      '#schule',
      '![[skizze.png|Skizze]]',
      '[[brief.txt]]',
      '![[Bücher]]',
      '> [!warning] Achtung\n> Text',
      '> [!note]- Mehr\n> Innen',
    ])
      expect(start).toContain(part);
    expect(first['Start/Bücher/Faust.md']).toMatch(
      /^---\ncreated: .*\nupdated: .*\nStatus: Offen\nSeiten: 120\n---\nZusammenfassung zu \[\[Emilia\]\]\n$/,
    );
    expect(first['Start/Bücher.md']).toContain('| [[Faust]] | Offen | 120 |');
    expect(first['Start/Bücher.csv']).toContain('Neu,Offen,7');

    // In einen leeren Workspace einspielen und wieder exportieren
    const other = (await owner.post('/api/workspaces', { name: 'Kopie' })).body.id as string;
    // Bilder als Bytes: der Text-Umweg der Prüfung würde sie zerstören
    await importZip({ ...first, 'Anhänge/skizze.png': PNG }, other);
    const second = await exportZip(owner, `/api/workspaces/${other}/export`);
    const stable = (files: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [k, v.replace(/^(created|updated): .*$/gm, '$1')]),
      );
    expect(stable(second)).toEqual(stable(first));
    // Zeitstempel überstehen die Reise
    expect(second['Start.md']!.split('\n')[1]).toBe(first['Start.md']!.split('\n')[1]);
  });

  it('nur Sichtbares, Namen ohne Sonderzeichen, gleiche Titel', async () => {
    const { client: member } = await addMember(app, owner, ws, 'alex@example.com');
    const make = async (c: Client, body: object) =>
      (await c.post(`/api/workspaces/${ws}/pages`, body)).body.id as string;
    await make(member, { title: 'Geheim', scope: 'PRIVATE' });
    const a = await make(owner, { title: 'Wer/Was: "Warum?" #1' });
    await make(owner, { title: 'Doppelt' });
    await make(owner, { title: 'Doppelt', parentId: a });
    await make(owner, { title: 'Doppelt', parentId: a });
    const files = await exportZip(owner, `/api/workspaces/${ws}/export`);
    expect(Object.keys(files).sort()).toEqual([
      '.obsidian/app.json',
      'Doppelt.md',
      'Wer Was Warum 1.md',
      'Wer Was Warum 1/Doppelt (2).md',
      'Wer Was Warum 1/Doppelt.md',
    ]);
    const text = files['Wer Was Warum 1.md']!;
    expect(text).toContain('title: "Wer/Was: \\"Warum?\\" #1"');
    // Gleicher Name mehrmals: voller Pfad im Verweis
    expect(text).toContain('[[Wer Was Warum 1/Doppelt|Doppelt]]');

    const one = await exportZip(owner, `/api/pages/${a}/export?format=obsidian`);
    expect(Object.keys(one)).toHaveLength(4);
    expect(Object.keys(await exportZip(member, `/api/workspaces/${ws}/export`))).toContain(
      'Geheim.md',
    );
    const foreign = await owner.post('/api/workspaces', { name: 'Fremd' });
    expect((await member.get(`/api/workspaces/${foreign.body.id}/export`)).status).toBe(404);
  });
});
