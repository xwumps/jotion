import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DOC_FRAGMENT } from '@jotion/editor';
import type { PermissionLevel } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DocStore } from '../src/collab/doc-store';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/**
 * 1.3.9: Stufe "interagieren". To-dos abhaken, vorhandene Optionen wählen und Knöpfe drücken,
 * aber keinen Text ändern und nichts anlegen.
 */
let app: NestFastifyApplication;
let owner: Client;
let member: Client;
let ws: string;
let memberId: string;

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
  const m = await addMember(app, owner, ws, 'member@test.local');
  member = m.client;
  memberId = m.userId;
});

const share = (pageId: string, level: PermissionLevel) =>
  owner.put(`/api/pages/${pageId}/permissions`, { userId: memberId, level });

/** Seite mit zwei To-dos, gespeichert wie vom Collab-Server */
async function pageWithTodos(): Promise<string> {
  const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Liste', scope: 'TEAM' }))
    .body;
  const store = app.get(DocStore);
  const doc = await store.loadDoc(page.id);
  const before = Y.encodeStateVector(doc);
  doc.transact(() => {
    const list = new Y.XmlElement('taskList');
    doc.getXmlFragment(DOC_FRAGMENT).push([list]);
    list.setAttribute('id', 'list-1');
    for (const id of ['todo-1', 'todo-2']) {
      const item = new Y.XmlElement('taskItem');
      list.push([item]);
      item.setAttribute('id', id);
      item.setAttribute('checked', false as unknown as string);
      const p = new Y.XmlElement('paragraph');
      item.push([p]);
      const t = new Y.XmlText();
      p.insert(0, [t]);
      t.insert(0, `Aufgabe ${id}`);
    }
  });
  await store.append(page.id, Y.encodeStateAsUpdate(doc, before), null);
  await store.compact(page.id, doc, null);
  doc.destroy();
  return page.id;
}

const checkedBy = async (pageId: string) => {
  const doc = (await owner.get(`/api/pages/${pageId}/content`)).body.doc;
  return doc.content[0].content.map(
    (n: { attrs: { checkedBy?: string | null } }) => n.attrs.checkedBy ?? null,
  );
};

const checkedStates = async (pageId: string) => {
  const doc = (await owner.get(`/api/pages/${pageId}/content`)).body.doc;
  return doc.content[0].content.map((n: { attrs: { checked: boolean } }) => n.attrs.checked);
};

describe('Stufe interagieren: To-dos', () => {
  it('hakt ein To-do ab, ohne den Text ändern zu dürfen', async () => {
    const pageId = await pageWithTodos();
    await share(pageId, 'interact');
    const page = (await member.get(`/api/pages/${pageId}`)).body;
    expect(page.level).toBe('interact');
    expect(page.canEdit).toBe(false);

    expect((await member.put(`/api/pages/${pageId}/tasks/todo-2`, { checked: true })).status).toBe(
      204,
    );
    expect(await checkedStates(pageId)).toEqual([false, true]);
    // 1.3.9: Wer abgehakt hat, steht am To-do
    expect(await checkedBy(pageId)).toEqual([null, memberId]);
    expect((await member.put(`/api/pages/${pageId}/tasks/todo-2`, { checked: false })).status).toBe(
      204,
    );
    expect(await checkedStates(pageId)).toEqual([false, false]);
    expect(await checkedBy(pageId)).toEqual([null, null]);

    // Unbekannter Block, ungültige Eingaben, Titel bleibt gesperrt
    expect((await member.put(`/api/pages/${pageId}/tasks/fehlt`, { checked: true })).status).toBe(
      404,
    );
    expect((await member.put(`/api/pages/${pageId}/tasks/list-1`, { checked: true })).status).toBe(
      404,
    );
    expect((await member.put(`/api/pages/${pageId}/tasks/todo-1`, { checked: 'ja' })).status).toBe(
      422,
    );
    expect((await member.patch(`/api/pages/${pageId}`, { title: 'x' })).status).toBe(403);
  });

  it('Kommentieren und Ansehen dürfen nicht abhaken, gesperrte Seiten auch nicht', async () => {
    const pageId = await pageWithTodos();
    for (const level of ['comment', 'view'] as const) {
      await share(pageId, level);
      expect(
        (await member.put(`/api/pages/${pageId}/tasks/todo-1`, { checked: true })).status,
      ).toBe(403);
    }
    await share(pageId, 'interact');
    await owner.patch(`/api/pages/${pageId}`, { settings: { locked: true } });
    expect((await member.put(`/api/pages/${pageId}/tasks/todo-1`, { checked: true })).status).toBe(
      403,
    );
    expect(await checkedStates(pageId)).toEqual([false, false]);
  });
});

describe('Stufe interagieren: Datenbanken', () => {
  it('setzt Häkchen, Status und Auswahl, aber keinen Text und keine neuen Zeilen', async () => {
    const d = (await owner.post(`/api/workspaces/${ws}/databases`, { title: 'DB', scope: 'TEAM' }))
      .body;
    const prop = async (body: object) =>
      (await owner.post(`/api/databases/${d.id}/properties`, body)).body;
    const done = await prop({ name: 'Fertig', type: 'checkbox' });
    const status = await prop({ name: 'Status', type: 'status' });
    const tags = await prop({
      name: 'Tags',
      type: 'multi_select',
      config: {
        options: [{ id: '01900000-0000-7000-8000-000000000001', name: 'A', color: 'red' }],
      },
    });
    const note = await prop({ name: 'Notiz', type: 'text' });
    const row = (await owner.post(`/api/databases/${d.id}/rows`, { title: 'Zeile' })).body;
    await share(d.id, 'interact');

    const info = (await member.get(`/api/databases/${d.id}`)).body;
    expect(info.canEdit).toBe(false);
    expect(info.canInteract).toBe(true);

    const set = (body: object) =>
      member.patch(`/api/databases/${d.id}/rows/${row.id}/properties`, body);
    const ok = await set({
      values: {
        [done.id]: true,
        [status.id]: status.config.options[1].id,
        [tags.id]: ['01900000-0000-7000-8000-000000000001'],
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.values[done.id]).toBe(true);

    // Neue Option, Text, Titel und neue Zeilen bleiben "bearbeiten" vorbehalten
    expect(
      (await set({ values: { [tags.id]: ['01900000-0000-7000-8000-0000000000ff'] } })).status,
    ).toBe(422);
    expect((await set({ values: { [note.id]: 'Hallo' } })).status).toBe(403);
    expect((await set({ title: 'Neu', values: {} })).status).toBe(403);
    expect((await member.post(`/api/databases/${d.id}/rows`, { title: 'x' })).status).toBe(403);
    expect(
      (await member.post(`/api/databases/${d.id}/properties`, { name: 'P', type: 'text' })).status,
    ).toBe(403);

    await share(d.id, 'comment');
    expect((await member.get(`/api/databases/${d.id}`)).body.canInteract).toBe(false);
    expect((await set({ values: { [done.id]: false } })).status).toBe(403);
  });

  it('drückt Knöpfe in Zeilen', async () => {
    const d = (await owner.post(`/api/workspaces/${ws}/databases`, { title: 'DB', scope: 'TEAM' }))
      .body;
    const flag = (
      await owner.post(`/api/databases/${d.id}/properties`, { name: 'Markiert', type: 'checkbox' })
    ).body;
    const btn = (
      await owner.post(`/api/databases/${d.id}/properties`, {
        name: 'Knopf',
        type: 'button',
        config: { label: 'Markieren' },
      })
    ).body;
    await owner.post(`/api/workspaces/${ws}/automations`, {
      name: 'Markieren',
      databaseId: d.id,
      trigger: { type: 'button', propertyId: btn.id },
      actions: [{ type: 'set_property', propertyId: flag.id, value: { kind: 'toggle' } }],
    });
    const row = (await owner.post(`/api/databases/${d.id}/rows`, { title: 'Zeile' })).body;
    const click = () => member.post(`/api/databases/${d.id}/rows/${row.id}/buttons/${btn.id}`);

    await share(d.id, 'comment');
    expect((await click()).status).toBe(403);
    await share(d.id, 'interact');
    expect((await click()).status).toBe(200);
    const after = (await owner.get(`/api/databases/${d.id}/rows/${row.id}`)).body;
    expect(after.values[flag.id]).toBe(true);
  });
});

describe('Stufe interagieren: Freigabelink', () => {
  it('Gast mit Interagieren-Link hakt ab, bearbeitet aber nicht', async () => {
    const pageId = await pageWithTodos();
    const link = (await owner.post(`/api/pages/${pageId}/share-links`, { level: 'interact' })).body;
    expect(link.level).toBe('interact');
    const token = link.url.split('/share/')[1]!;
    const guest = new Client(app);
    expect((await guest.get(`/api/share/${token}`)).body.requiresName).toBe(true);
    expect((await guest.post(`/api/share/${token}/join`, { name: 'Alex Gast' })).status).toBe(200);
    expect((await guest.get(`/api/pages/${pageId}`)).body.level).toBe('interact');
    expect((await guest.put(`/api/pages/${pageId}/tasks/todo-1`, { checked: true })).status).toBe(
      204,
    );
    expect(await checkedStates(pageId)).toEqual([true, false]);
    expect((await guest.patch(`/api/pages/${pageId}`, { title: 'x' })).status).toBe(403);
  });
});

describe('Stufe interagieren: Button-Blöcke', () => {
  /** Seite mit einem Button-Block, der eine Automatisierung auslöst, die eine Zeile anlegt */
  async function pageWithButton() {
    const page = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Knöpfe', scope: 'TEAM' })
    ).body;
    const d = (
      await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Log', parentId: page.id })
    ).body;
    const a = (
      await owner.post(`/api/workspaces/${ws}/automations`, {
        name: 'Eintragen',
        databaseId: null,
        trigger: { type: 'button' },
        actions: [{ type: 'create_row', databaseId: d.id, title: 'Gedrückt' }],
      })
    ).body;
    const store = app.get(DocStore);
    const doc = await store.loadDoc(page.id);
    const before = Y.encodeStateVector(doc);
    doc.transact(() => {
      const btn = new Y.XmlElement('buttonBlock');
      doc.getXmlFragment(DOC_FRAGMENT).push([btn]);
      btn.setAttribute('id', 'btn-1');
      btn.setAttribute('label', 'Eintragen');
      btn.setAttribute('automationId', a.id);
    });
    await store.append(page.id, Y.encodeStateAsUpdate(doc, before), null);
    await store.compact(page.id, doc, null);
    doc.destroy();
    return { pageId: page.id as string, automationId: a.id as string, dbId: d.id as string };
  }

  const rowCount = async (dbId: string) =>
    (await owner.post(`/api/databases/${dbId}/query`, {})).body.rows.length;

  it('Gast mit Interagieren-Link drückt einen Knopf der geteilten Seite', async () => {
    const { pageId, automationId, dbId } = await pageWithButton();
    const join = async (level: string) => {
      const link = (await owner.post(`/api/pages/${pageId}/share-links`, { level })).body;
      const guest = new Client(app);
      const token = link.url.split('/share/')[1]!;
      await guest.post(`/api/share/${token}/join`, { name: 'Alex Gast' });
      return guest;
    };
    const run = (c: Client, body: object) => c.post(`/api/automations/${automationId}/run`, body);

    const commenter = await join('comment');
    expect((await run(commenter, { pageId })).status).toBe(404);
    const guest = await join('interact');
    // Ohne Seite oder mit einer Seite, auf der der Knopf nicht steht, gibt es keinen Zugriff
    expect((await run(guest, {})).status).toBe(404);
    const res = await run(guest, { pageId });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('succeeded');
    expect(await rowCount(dbId)).toBe(1);
  });
});

describe('Geteilt zum Abhaken (sharedForInteraction)', () => {
  it('nur wenn außer mir noch jemand mindestens interagieren darf', async () => {
    const shared = async (c: Client, id: string) =>
      (await c.get(`/api/pages/${id}`)).body.sharedForInteraction;
    const priv = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Privat', scope: 'PRIVATE' })
    ).body;
    expect(await shared(owner, priv.id)).toBe(false);

    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Team', scope: 'TEAM' }))
      .body;
    // Team-Seite: das Mitglied hat ohne Angabe volle Rechte
    expect(await shared(owner, page.id)).toBe(true);
    await owner.put(`/api/pages/${page.id}/permissions`, { userId: null, level: 'none' });
    expect(await shared(owner, page.id)).toBe(false);
    await share(page.id, 'view');
    expect(await shared(owner, page.id)).toBe(false);
    await share(page.id, 'interact');
    expect(await shared(owner, page.id)).toBe(true);
    // Aus Sicht des Mitglieds kann der Owner abhaken
    expect(await shared(member, page.id)).toBe(true);
    await share(page.id, 'none');

    // Leselink mit Gast zählt nicht, Interagieren-Link mit Gast schon
    const join = async (level: string) => {
      const link = (await owner.post(`/api/pages/${page.id}/share-links`, { level })).body;
      const guest = new Client(app);
      await guest.post(`/api/share/${link.url.split('/share/')[1]}/join`, { name: 'Alex Gast' });
      return link;
    };
    await join('view');
    expect(await shared(owner, page.id)).toBe(false);
    await join('interact');
    expect(await shared(owner, page.id)).toBe(true);
  });
});
