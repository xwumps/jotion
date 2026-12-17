import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/**
 * Optionen aus einer Datenbank: Auswahl-Spalten übernehmen die Zeilentitel einer anderen
 * Datenbank und bleiben aktuell (neue, umbenannte, gelöschte Zeilen). Quelle nur lesbar.
 */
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

interface Option {
  id: string;
  name: string;
  rowId?: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ok = <T = any>(res: { status: number; body: unknown }, status = 200): T => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as T;
};
const db = async (title: string, c: Client = owner, scope = 'TEAM') =>
  ok<{ id: string }>(await c.post(`/api/workspaces/${ws}/databases`, { title, scope }), 201);
const row = async (dbId: string, title: string, values: object = {}) =>
  ok<{ id: string; values: Record<string, unknown> }>(
    await owner.post(`/api/databases/${dbId}/rows`, { title, values }),
    201,
  );
const options = async (dbId: string, propId: string): Promise<Option[]> => {
  const d = ok<{ properties: { id: string; config: { options: Option[] } }[] }>(
    await owner.get(`/api/databases/${dbId}`),
  );
  return d.properties.find((p) => p.id === propId)!.config.options;
};

describe('Optionen aus einer Datenbank', () => {
  it('übernimmt Zeilentitel und hält sie aktuell', async () => {
    const subjects = await db('Fächer');
    const mathe = await row(subjects.id, 'Mathematik');
    const deutsch = await row(subjects.id, 'Deutsch');
    const tasks = await db('Aufgaben');
    const fach = ok<{ id: string; config: { options: Option[]; optionsFrom: string } }>(
      await owner.post(`/api/databases/${tasks.id}/properties`, {
        name: 'Fach',
        type: 'select',
        config: { options: [], optionsFrom: subjects.id },
      }),
      201,
    );
    expect(fach.config.optionsFrom).toBe(subjects.id);
    expect(fach.config.options.map((o) => [o.name, o.rowId])).toEqual([
      ['Mathematik', mathe.id],
      ['Deutsch', deutsch.id],
    ]);
    const matheOption = fach.config.options[0]!.id;
    const task = await row(tasks.id, 'Aufgabe 1', { [fach.id]: matheOption });

    // Neue Zeile: neue Option
    await row(subjects.id, 'Englisch');
    expect((await options(tasks.id, fach.id)).map((o) => o.name)).toEqual([
      'Mathematik',
      'Deutsch',
      'Englisch',
    ]);

    // Umbenennen: gleiche Option, Wert bleibt
    ok(
      await owner.patch(`/api/databases/${subjects.id}/rows/${mathe.id}/properties`, {
        title: 'Mathe',
        values: {},
      }),
    );
    const renamed = await options(tasks.id, fach.id);
    expect(renamed[0]).toMatchObject({ id: matheOption, name: 'Mathe' });
    const t = ok<{ values: Record<string, unknown> }>(
      await owner.get(`/api/databases/${tasks.id}/rows/${task.id}`),
    );
    expect(t.values[fach.id]).toBe(matheOption);

    // Gelöschte Zeile: Option bleibt, ohne Herkunft
    ok(await owner.post(`/api/databases/${subjects.id}/rows/trash`, { rowIds: [deutsch.id] }));
    const afterTrash = await options(tasks.id, fach.id);
    expect(afterTrash.find((o) => o.name === 'Deutsch')).toBeDefined();
    expect(afterTrash.find((o) => o.name === 'Deutsch')!.rowId).toBeUndefined();

    // Quelle lösen: Optionen bleiben, Änderungen kommen nicht mehr an
    ok(
      await owner.patch(`/api/databases/${tasks.id}/properties/${fach.id}`, {
        config: { options: afterTrash, optionsFrom: null },
      }),
    );
    await row(subjects.id, 'Physik');
    expect((await options(tasks.id, fach.id)).map((o) => o.name)).not.toContain('Physik');
  });

  it('Quelle muss eine lesbare Datenbank im Workspace sein', async () => {
    const tasks = await db('Aufgaben');
    const page = ok<{ id: string }>(
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Seite' }),
      201,
    );
    const bad = await owner.post(`/api/databases/${tasks.id}/properties`, {
      name: 'Fach',
      type: 'multi_select',
      config: { optionsFrom: page.id },
    });
    expect(bad.status).toBe(422);

    // Private Datenbank eines anderen Mitglieds: nicht lesbar
    const member = await addMember(app, owner, ws, 'member@test.local');
    const priv = await db('Geheim', member.client, 'PRIVATE');
    const hidden = await owner.post(`/api/databases/${tasks.id}/properties`, {
      name: 'Fach',
      type: 'select',
      config: { optionsFrom: priv.id },
    });
    expect(hidden.status).toBe(422);
    expect(JSON.stringify(hidden.body)).not.toContain('Geheim');
  });
});
