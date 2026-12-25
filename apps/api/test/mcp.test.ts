import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { DOC_FRAGMENT, pageDocName } from '@jotion/editor';
import type { PrismaClient } from '@jotion/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { addMember, Client, createTestApp, PUBLIC_URL, resetState, setupOwner } from './helpers';

/** MCP-Server und Markdown-Schnittstelle: Werkzeuge, Rechte, gleichzeitiges Schreiben, Gedächtnis. */
let app: NestFastifyApplication;
let db: PrismaClient;
let port: number;
let owner: Client;
let ws: string;
let write: string;
let read: string;

beforeAll(async () => {
  ({ app, db, port } = await createTestApp({ listen: true }));
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  ({ client: owner, workspaceId: ws } = await setupOwner(app));
  write = await tokenFor(owner, 'write');
  read = await tokenFor(owner, 'read');
});

async function tokenFor(c: Client, scope: 'read' | 'write'): Promise<string> {
  return (await c.post('/api/me/tokens', { name: `KI ${scope}`, scope })).body.token as string;
}

const ACCEPT = 'application/json, text/event-stream';
async function rpc(
  token: string | null,
  method: string,
  params: unknown = {},
  headers: Record<string, string> = {},
) {
  const res = await new Client(app).post(
    '/api/mcp',
    { jsonrpc: '2.0', id: 1, method, params },
    { accept: ACCEPT, ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
  );
  // Ältere Protokollfassungen antworten als Ereignis, neuere als JSON
  if (typeof res.body === 'string') {
    const data = /^data: (.+)$/m.exec(res.body)?.[1];
    if (data) res.body = JSON.parse(data);
  }
  return res;
}
async function call(token: string, name: string, args: object = {}) {
  const { body } = await rpc(token, 'tools/call', { name, arguments: args });
  const text = (body.result?.content?.[0]?.text ?? JSON.stringify(body.error)) as string;
  let json: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    json = JSON.parse(text);
  } catch {
    /* reiner Text */
  }
  return { text, json, error: Boolean(body.result?.isError ?? body.error) };
}
const page = async (title: string, input: object = {}) =>
  (await owner.post(`/api/workspaces/${ws}/pages`, { title, scope: 'PRIVATE', ...input })).body;
const markdownOf = async (id: string) =>
  (await owner.get(`/api/pages/${id}/markdown`)).body.markdown as string;

describe('MCP: Protokoll und Anmeldung', () => {
  it('Handshake, ping, Benachrichtigung, unbekannte Methode', async () => {
    const init = await rpc(write, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(init.status).toBe(200);
    expect(init.body.result).toMatchObject({
      protocolVersion: '2025-06-18',
      serverInfo: { name: 'jotion' },
      capabilities: { tools: {} },
    });
    expect(init.body.result.instructions).toContain('recall');
    // Unbekannte Fassung: der Server nennt eine, die er kann
    const old = await rpc(write, 'initialize', {
      protocolVersion: '1999-01-01',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(old.body.result.protocolVersion).toMatch(/^20\d\d-/);
    expect((await rpc(write, 'ping')).body.result).toEqual({});
    expect((await rpc(write, 'gibt/es/nicht')).body.error.code).toBe(-32601);
    const note = await new Client(app).post(
      '/api/mcp',
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { accept: ACCEPT, authorization: `Bearer ${write}` },
    );
    expect(note.status).toBe(202);
    const c = new Client(app);
    const auth = { authorization: `Bearer ${write}`, accept: ACCEPT };
    expect((await c.get('/api/mcp', auth)).status).toBe(405);
    expect((await c.request('DELETE', '/api/mcp', undefined, auth)).status).toBe(405);
  });

  it('nur mit gültigem Token, nicht mit Cookie, nicht von fremden Webseiten', async () => {
    for (const token of [null, 'jtn_falsch', 'xyz']) {
      const r = await rpc(token, 'tools/list');
      expect(r.status).toBe(401);
      expect(r.headers['www-authenticate']).toMatch(/^Bearer/);
    }
    const viaCookie = await owner.post(
      '/api/mcp',
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      { accept: ACCEPT },
    );
    expect(viaCookie.status).toBe(401);
    const foreign = await rpc(write, 'tools/list', {}, { origin: 'https://boese.example.com' });
    expect(foreign.status).toBe(403);
    expect((await rpc(write, 'tools/list', {}, { origin: PUBLIC_URL })).status).toBe(200);
  });

  it('Gäste erreichen weder MCP noch Markdown außerhalb der Freigabe', async () => {
    const p = await page('Geteilt', { scope: 'TEAM' });
    const secret = await page('Geheim');
    const link = (await owner.post(`/api/pages/${p.id}/share-links`, { level: 'view' })).body;
    const guest = new Client(app);
    const join = await guest.post(`/api/share/${link.url.split('/share/')[1]}/join`, {});
    expect(join.status).toBeLessThan(300);
    expect((await guest.get(`/api/pages/${p.id}/markdown`)).status).toBe(404);
    expect((await guest.get(`/api/pages/${secret.id}/markdown`)).status).toBe(404);
    expect((await guest.get(`/api/workspaces/${ws}/ai-memory`)).status).toBe(404);
    expect((await guest.post('/api/me/tokens', { name: 'x', scope: 'read' })).status).toBe(404);
    expect((await guest.post('/api/mcp', {}, { accept: ACCEPT })).status).toBe(404);
  });

  it('nur lesendes Token sieht und benutzt nur lesende Werkzeuge', async () => {
    type Tool = { name: string; annotations: { readOnlyHint: boolean } };
    const all = (await rpc(write, 'tools/list')).body.result.tools as Tool[];
    const some = (await rpc(read, 'tools/list')).body.result.tools as Tool[];
    expect(all).toHaveLength(17);
    expect(some.map((t) => t.name).sort()).toEqual(
      all
        .filter((t) => t.annotations.readOnlyHint)
        .map((t) => t.name)
        .sort(),
    );
    expect(some.map((t) => t.name)).not.toContain('remember');
    expect((await call(read, 'create_page', { title: 'x' })).error).toBe(true);
    expect((await call(read, 'remember', { text: 'x' })).error).toBe(true);
    expect(await db.page.count({ where: { title: 'x' } })).toBe(0);
    expect((await call(read, 'recall')).text).toContain('Nothing');
  });
});

describe('MCP: Seiten', () => {
  it('anlegen, lesen, suchen, anhängen, ersetzen, umbenennen, verschieben, Papierkorb', async () => {
    expect((await call(write, 'list_workspaces')).json).toEqual([
      expect.objectContaining({ id: ws, default: true }),
    ]);
    const home = (await call(write, 'create_page', { title: 'Projekte', icon: '📁' })).json;
    const made = (
      await call(write, 'create_page', {
        title: 'Gartenhaus',
        parent_id: home.id,
        markdown: '## Material\n\n- [ ] Holz bestellen\n- [x] Skizze\n\nSiehe [[Projekte]].',
      })
    ).json;
    expect(made.url).toBe(`${PUBLIC_URL}/w/${ws}/p/${made.id}`);
    const stored = await db.page.findUniqueOrThrow({ where: { id: made.id } });
    expect(stored).toMatchObject({ scope: 'PRIVATE', parentId: home.id });

    const got = await call(read, 'get_page', { page_id: made.id });
    expect(got.text).toContain('"path"');
    expect(got.text).toContain('- [ ] Holz bestellen');
    expect(got.text).toContain(`[Projekte](/w/${ws}/p/${home.id})`);
    // Der Link zählt als Rückverweis
    const parent = (await call(read, 'get_page', { page_id: home.id })).text;
    expect(parent).toContain('"subpages"');
    expect(parent).toContain('"backlinks"');

    const hits = (await call(read, 'search', { query: 'Holz' })).json;
    expect(hits[0]).toMatchObject({ id: made.id, title: 'Gartenhaus' });

    await call(write, 'append_to_page', { page_id: made.id, markdown: 'Neuer **Absatz**' });
    expect(
      (
        await call(write, 'replace_in_page', {
          page_id: made.id,
          old_text: 'Holz bestellen',
          new_text: 'Holz abholen',
        })
      ).error,
    ).toBe(false);
    const md = await markdownOf(made.id);
    expect(md).toContain('- [ ] Holz abholen');
    expect(md.trim().endsWith('Neuer **Absatz**')).toBe(true);
    for (const old_text of ['gibt es nicht', 'e'])
      expect(
        (await call(write, 'replace_in_page', { page_id: made.id, old_text, new_text: 'x' })).error,
      ).toBe(true);
    expect(await markdownOf(made.id)).toBe(md);

    const moved = await call(write, 'update_page', {
      page_id: made.id,
      title: 'Gartenlaube',
      parent_id: null,
    });
    expect(moved.json).toMatchObject({ title: 'Gartenlaube', parent_id: null });
    const tree = (await call(read, 'list_pages')).text;
    expect(tree).toContain(`- Gartenlaube (${made.id})`);
    expect((await call(write, 'update_page', { page_id: home.id, parent_id: home.id })).error).toBe(
      true,
    );

    await call(write, 'trash_page', { page_id: made.id });
    expect((await db.page.findUniqueOrThrow({ where: { id: made.id } })).deletedAt).not.toBeNull();
    expect((await call(write, 'append_to_page', { page_id: made.id, markdown: 'x' })).error).toBe(
      true,
    );
    expect((await call(read, 'list_pages')).text).not.toContain('Gartenlaube');
  });

  it('list_pages zeigt nur den Teilbaum bis zur gewünschten Tiefe', async () => {
    const a = await page('A');
    const b = await page('B', { parentId: a.id });
    await page('C', { parentId: b.id });
    await page('Andere');
    const one = (await call(read, 'list_pages', { parent_id: a.id, depth: 1 })).text;
    expect(one).toBe(`- B (${b.id}) [1 subpages]`);
    expect((await call(read, 'list_pages', { depth: 3 })).text).toMatch(
      /- A .*\n {2}- B .*\n {4}- C /,
    );
  });

  it('lange Seiten in Abschnitten', async () => {
    const p = await page('Lang');
    const line = 'Zeile mit etwas Text darin.\n\n';
    await owner.post(`/api/pages/${p.id}/markdown`, { markdown: line.repeat(2500) });
    const first = (await call(read, 'get_page', { page_id: p.id })).text;
    expect(first).toContain('continue with offset 60000');
    const rest = (await call(read, 'get_page', { page_id: p.id, offset: 60000 })).text;
    expect(rest).not.toContain('truncated');
  });

  it('fremde Nutzer sehen und ändern nichts, gesperrte Seiten bleiben unverändert', async () => {
    const secret = await page('Tresor');
    await owner.post(`/api/pages/${secret.id}/markdown`, { markdown: 'Kombination 4711' });
    await call(write, 'remember', { text: 'Alex mag Tee' });
    const { client: other } = await addMember(app, owner, ws, 'alex@example.com');
    const t = await tokenFor(other, 'write');
    for (const [name, args] of [
      ['get_page', { page_id: secret.id }],
      ['append_to_page', { page_id: secret.id, markdown: 'x' }],
      ['replace_in_page', { page_id: secret.id, old_text: '4711', new_text: 'x' }],
      ['update_page', { page_id: secret.id, title: 'x' }],
      ['trash_page', { page_id: secret.id }],
      ['list_pages', { parent_id: secret.id }],
      ['create_page', { title: 'x', parent_id: secret.id }],
    ] as const) {
      const r = await call(t, name, args);
      expect(r.error, name).toBe(true);
      expect(r.text).not.toContain('Tresor');
    }
    expect((await call(t, 'list_pages')).text).not.toMatch(/Tresor|KI-Gedächtnis/);
    expect((await call(t, 'search', { query: 'Kombination' })).text).toBe('No results');
    expect((await call(t, 'recall')).text).toContain('Nothing');
    // [[Titel]] verrät nicht, ob es eine fremde Seite gibt
    const own = (await call(t, 'create_page', { title: 'Eigene', markdown: '[[Tresor]]' })).json;
    expect((await other.get(`/api/pages/${own.id}/markdown`)).body.markdown).toMatch(/Tresor/);
    expect((await other.get(`/api/pages/${own.id}/markdown`)).body.markdown).not.toContain('/p/');
    expect((await other.get(`/api/pages/${secret.id}/markdown`)).status).toBe(404);
    expect((await other.post(`/api/pages/${secret.id}/markdown`, { markdown: 'x' })).status).toBe(
      404,
    );

    const team = await page('Regeln', { scope: 'TEAM' });
    await owner.patch(`/api/pages/${team.id}`, { settings: { locked: true } });
    expect((await call(t, 'append_to_page', { page_id: team.id, markdown: 'x' })).error).toBe(true);
    expect(await markdownOf(secret.id)).toBe('Kombination 4711');
  });
});

describe('Schreiben bei offenem Editor', () => {
  it('Anhängen und Ersetzen treffen auf gleichzeitige Eingaben, ohne etwas zu verlieren', async () => {
    const p = await page('Gemeinsam');
    await owner.post(`/api/pages/${p.id}/markdown`, {
      markdown: 'Erster Absatz\n\nZweiter Absatz',
    });
    const cookie = owner.cookie!;
    class CookieSocket extends WebSocket {
      constructor(url: string, protocols?: string | string[]) {
        super(url, protocols, { headers: { cookie, origin: PUBLIC_URL } });
      }
    }
    const doc = new Y.Doc();
    const socket = new HocuspocusProviderWebsocket({
      url: `ws://127.0.0.1:${port}/collab`,
      WebSocketPolyfill: CookieSocket,
    });
    let synced = false;
    const provider = new HocuspocusProvider({
      websocketProvider: socket,
      name: pageDocName(p.id),
      document: doc,
      token: 'cookie',
      onSynced: () => (synced = true),
    });
    provider.attach();
    await expect.poll(() => synced, { timeout: 8000 }).toBe(true);
    const fragment = doc.getXmlFragment(DOC_FRAGMENT);
    const text = (fragment.get(0) as Y.XmlElement).get(0) as Y.XmlText;

    // Tippen, während fünf Programme anhängen und eines ersetzt
    const jobs = [
      ...[1, 2, 3, 4, 5].map((n) =>
        call(write, 'append_to_page', { page_id: p.id, markdown: `- Punkt ${n}` }),
      ),
      call(write, 'replace_in_page', {
        page_id: p.id,
        old_text: 'Zweiter Absatz',
        new_text: 'Zweiter Absatz, geändert',
      }),
    ];
    for (const ch of ' getippt') {
      text.insert(text.length, ch);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect((await Promise.all(jobs)).filter((r) => r.error)).toEqual([]);
    const all = ['Erster Absatz getippt', 'Zweiter Absatz, geändert', '- Punkt 1', '- Punkt 5'];
    await expect.poll(() => fragment.toJSON().includes('Punkt 5'), { timeout: 8000 }).toBe(true);
    await expect
      .poll(
        async () => {
          const md = await markdownOf(p.id);
          return all.filter((t) => !md.includes(t));
        },
        { timeout: 8000 },
      )
      .toEqual([]);
    expect(fragment.toJSON()).toContain('Zweiter Absatz, geändert');
    provider.destroy();
    socket.destroy();
  });
});

describe('REST: Seite als Markdown', () => {
  it('lesen als JSON und Text, anhängen, ersetzen, Fehlerfälle', async () => {
    const p = await page('Notiz');
    const url = `/api/pages/${p.id}/markdown`;
    const r = await owner.post(url, { markdown: '# Teil\n\nHallo Welt' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: p.id, title: 'Notiz', markdown: '# Teil\n\nHallo Welt' });
    const text = await owner.get(url, { accept: 'text/markdown' });
    expect(text.headers['content-type']).toContain('text/markdown');
    expect(text.body).toBe('# Notiz\n\n# Teil\n\nHallo Welt\n');
    expect(
      (await owner.patch(url, { oldText: 'Welt', newText: 'Jotion' })).body.markdown,
    ).toContain('Hallo Jotion');
    expect((await owner.patch(url, { oldText: 'l', newText: 'x' })).status).toBe(409);
    expect((await owner.patch(url, { oldText: 'fehlt', newText: 'x' })).status).toBe(422);
    expect((await owner.post(url, {})).status).toBe(422);
    const list = (
      await owner.post(`/api/workspaces/${ws}/databases`, { title: 'L', scope: 'PRIVATE' })
    ).body;
    expect((await owner.get(`/api/pages/${list.id}/markdown`)).status).toBe(400);
    const c = new Client(app);
    const auth = { authorization: `Bearer ${read}` };
    expect((await c.get(url, auth)).status).toBe(200);
    expect((await c.post(url, { markdown: 'x' }, auth)).status).toBe(403);
  });
});

describe('MCP: Datenbanken', () => {
  it('Schema, Abfrage mit Namen, Zeilen anlegen und ändern', async () => {
    const id = (
      await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Aufgaben', scope: 'PRIVATE' })
    ).body.id as string;
    const prop = async (name: string, type: string, config?: object) => {
      const r = await owner.post(`/api/databases/${id}/properties`, {
        name,
        type,
        ...(config ? { config } : {}),
      });
      expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    };
    const optionId = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    await prop('Bereich', 'select', {
      options: [
        { id: optionId(1), name: 'Schule', color: 'blue' },
        { id: optionId(2), name: 'Privat', color: 'green' },
      ],
    });
    await prop('Fällig', 'date');
    await prop('Punkte', 'number');
    await prop('Wichtig', 'checkbox');
    await prop('Wer', 'person');

    expect((await call(read, 'list_databases', { query: 'aufg' })).json[0].id).toBe(id);
    const schema = (await call(read, 'get_database_schema', { database_id: id })).json;
    expect(schema.properties).toContainEqual(
      expect.objectContaining({ name: 'Bereich', options: ['Schule', 'Privat'] }),
    );
    const row = (
      await call(write, 'create_database_row', {
        database_id: id,
        title: 'Referat',
        properties: {
          bereich: 'schule',
          Fällig: '2027-01-15',
          Punkte: 3,
          Wichtig: true,
          Wer: 'me',
        },
        markdown: 'Gliederung',
      })
    ).json;
    expect(row.properties).toMatchObject({
      Bereich: 'Schule',
      Punkte: 3,
      Wichtig: true,
      Wer: 'Olivia Owner',
    });
    expect(row.properties['Fällig']).toContain('2027');
    await call(write, 'create_database_row', {
      database_id: id,
      title: 'Einkauf',
      properties: { Bereich: 'Privat', Punkte: 1 },
    });
    const titles = async (args: object) =>
      (await call(read, 'query_database', { database_id: id, ...args })).json.rows.map(
        (r: { title: string }) => r.title,
      );
    expect(await titles({ filters: [{ property: 'Bereich', value: 'Schule' }] })).toEqual([
      'Referat',
    ]);
    expect(
      await titles({
        filters: [{ property: 'Fällig', operator: 'is_after', value: '2027-01-01' }],
      }),
    ).toEqual(['Referat']);
    expect(await titles({ sorts: [{ property: 'Punkte' }] })).toEqual(['Einkauf', 'Referat']);
    expect(
      await titles({
        match: 'any',
        filters: [
          { property: 'Punkte', operator: 'greater_than', value: 2 },
          { property: 'title', operator: 'contains', value: 'kauf' },
        ],
      }),
    ).toHaveLength(2);

    const changed = (
      await call(write, 'update_database_row', {
        database_id: id,
        row_id: row.id,
        properties: { Punkte: null, Wichtig: false },
      })
    ).json;
    expect(changed.properties).toMatchObject({ Punkte: null, Wichtig: false, Bereich: 'Schule' });
    const got = (await call(read, 'get_page', { page_id: row.id })).text;
    expect(got).toContain('"Bereich": "Schule"');
    expect(got).toContain('Gliederung');

    // Falsche Namen: Meldung nennt, was es gibt, geändert wird nichts
    const bad = await call(write, 'update_database_row', {
      database_id: id,
      row_id: row.id,
      properties: { Bereich: 'Arbeit' },
    });
    expect(bad.error).toBe(true);
    expect(bad.text).toContain('Schule, Privat');
    expect(
      (await call(read, 'query_database', { database_id: id, filters: [{ property: 'Foo' }] }))
        .text,
    ).toContain('Bereich');
  });
});

describe('MCP: Gedächtnis', () => {
  it('merken, erinnern, vergessen als normale Seiten', async () => {
    const memory = async () => (await owner.get(`/api/workspaces/${ws}/ai-memory`)).body;
    expect(await memory()).toEqual({ pageId: null, topics: [], oauth: true });
    // Gleichzeitig: trotzdem nur eine Gedächtnis-Seite und ein Thema
    const made = await Promise.all([
      call(write, 'remember', { text: 'Alex trinkt lieber Tee als Kaffee', topic: 'Vorlieben' }),
      call(write, 'remember', { text: 'Alex steht um 6 Uhr auf', topic: 'vorlieben' }),
      call(write, 'remember', { text: 'Der Müll wird dienstags abgeholt' }),
    ]);
    expect(made.map((m) => m.json?.status)).toEqual(Array(3).fill('remembered'));
    const m = await memory();
    expect(
      m.topics
        .map((t: { title: string; entries: number }) => [t.title.toLowerCase(), t.entries])
        .sort(),
    ).toEqual([
      ['allgemein', 1],
      ['vorlieben', 2],
    ]);
    expect(await db.page.count({ where: { title: 'KI-Gedächtnis' } })).toBe(1);
    const root = await db.page.findUniqueOrThrow({ where: { id: m.pageId } });
    expect(root).toMatchObject({ scope: 'PRIVATE', kind: 'PAGE' });
    const topic = m.topics.find((t: { title: string }) => t.title.toLowerCase() === 'vorlieben').id;
    expect(await markdownOf(topic)).toMatch(/^- \d{4}-\d{2}-\d{2}: Alex/);

    // Doppeltes nicht noch einmal
    const again = await call(write, 'remember', {
      text: 'alex trinkt lieber Tee als Kaffee',
      topic: 'Vorlieben',
    });
    expect(again.json.status).toBe('already known');

    // Von Hand Geschriebenes zählt mit
    await owner.post(`/api/pages/${topic}/markdown`, { markdown: '- Mag **Käsekuchen**' });
    await owner.post(`/api/pages/${m.pageId}/markdown`, { markdown: 'Sprich mich mit du an.' });
    const all = (await call(read, 'recall')).json;
    expect(all.about).toContain('Sprich mich mit du an.');
    expect(all.entries).toHaveLength(4);
    const hit = (await call(read, 'recall', { query: 'kasekuchen' })).json.entries;
    expect(hit.map((e: { text: string }) => e.text)).toEqual(['Mag **Käsekuchen**']);

    // Vergessen: mehrdeutig, per Text, per ID; der alte Stand bleibt im Verlauf
    expect((await call(write, 'forget', { text: 'Alex' })).error).toBe(true);
    expect((await call(write, 'forget', { text: 'käsekuchen' })).error).toBe(false);
    expect((await call(write, 'forget', { entry_id: again.json.entry_id })).error).toBe(false);
    expect((await call(write, 'forget', { entry_id: again.json.entry_id })).error).toBe(true);
    expect((await memory()).topics.find((t: { id: string }) => t.id === topic).entries).toBe(1);
    const history = (await owner.get(`/api/pages/${topic}/history`)).body;
    expect(history.length).toBeGreaterThan(0);

    // Umbenannte Seite wird weiter benutzt, gelöschte neu angelegt
    await owner.patch(`/api/pages/${m.pageId}`, { title: 'Gehirn' });
    await call(write, 'remember', { text: 'Noch etwas' });
    expect((await memory()).pageId).toBe(m.pageId);
    await owner.del(`/api/pages/${m.pageId}`);
    expect((await call(read, 'recall')).text).toContain('Nothing');
    expect((await owner.post(`/api/workspaces/${ws}/ai-memory`)).body.pageId).not.toBe(m.pageId);
  });

  it('mehrzeilige Texte bleiben ein Eintrag', async () => {
    const r = await call(write, 'remember', { text: 'Zeile eins\n# Zeile zwei\n- drei' });
    expect(r.error, r.text).toBe(false);
    expect((await call(read, 'recall')).json.entries).toHaveLength(1);
  });
});
