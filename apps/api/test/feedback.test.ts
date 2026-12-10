import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { describeBrowser } from '../src/feedback/feedback.service';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** 1.2: Feedback senden, im Admin-Bereich sehen, GitHub-Issue ohne persönliche Daten. */
let app: NestFastifyApplication;
let admin: Client;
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
  admin = o.client;
  ws = o.workspaceId;
});

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

describe('Feedback', () => {
  it('Mitglied sendet, nur Admins sehen es, Issue-Link ohne Name, E-Mail und Pfad', async () => {
    const { client: member } = await addMember(app, admin, ws, 'mia@test.local');
    const sent = await member.post(
      '/api/feedback',
      {
        kind: 'PROBLEM',
        text: 'Das Board springt beim Ziehen\nZweite Zeile',
        path: `/w/${ws}/p/abc`,
      },
      { 'user-agent': IPHONE },
    );
    expect(sent.status).toBe(201);

    expect((await member.get('/api/admin/feedback')).status).toBe(403);
    expect((await member.get('/api/auth/me')).body.openFeedback).toBeUndefined();
    expect((await admin.get('/api/auth/me')).body.openFeedback).toBe(1);

    const list = (await admin.get('/api/admin/feedback')).body;
    expect(list).toHaveLength(1);
    const f = list[0];
    expect(f).toMatchObject({
      kind: 'PROBLEM',
      path: `/w/${ws}/p/abc`,
      browser: 'Safari auf iPhone',
      user: { name: 'mia', email: 'mia@test.local' },
      doneAt: null,
    });
    const url = new URL(f.issueUrl);
    expect(url.origin + url.pathname).toBe('https://github.com/xwumps/jotion/issues/new');
    expect(url.searchParams.get('title')).toBe('[Problem] Das Board springt beim Ziehen');
    expect(url.searchParams.get('labels')).toBe('feedback');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('Zweite Zeile');
    expect(body).toContain('Safari auf iPhone');
    expect(f.issueUrl).not.toContain('mia');
    expect(f.issueUrl).not.toContain(ws);

    // Erledigt und wieder offen
    const done = await admin.patch(`/api/admin/feedback/${f.id}`, { done: true });
    expect(done.body.doneAt).not.toBeNull();
    expect((await admin.get('/api/admin/feedback')).body).toEqual([]);
    expect((await admin.get('/api/admin/feedback?status=done')).body).toHaveLength(1);
    expect((await admin.get('/api/auth/me')).body.openFeedback).toBe(0);
    await admin.patch(`/api/admin/feedback/${f.id}`, { done: false });
    expect((await admin.get('/api/admin/feedback')).body).toHaveLength(1);

    expect((await member.del(`/api/admin/feedback/${f.id}`)).status).toBe(403);
    expect((await admin.del(`/api/admin/feedback/${f.id}`)).status).toBe(204);
    expect((await admin.get('/api/admin/feedback')).body).toEqual([]);
  });

  it('prüft Eingaben und verlangt Anmeldung', async () => {
    expect(
      (await new Client(app).post('/api/feedback', { kind: 'PROBLEM', text: 'Hallo' })).status,
    ).toBe(401);
    expect((await admin.post('/api/feedback', { kind: 'LOB', text: 'Hallo' })).status).toBe(422);
    expect((await admin.post('/api/feedback', { kind: 'PROBLEM', text: 'x' })).status).toBe(422);
    expect(
      (await admin.post('/api/feedback', { kind: 'PROBLEM', text: 'Hallo', path: 'https://x' }))
        .status,
    ).toBe(422);
  });

  it('erkennt Browser grob', () => {
    expect(describeBrowser(IPHONE)).toBe('Safari auf iPhone');
    expect(
      describeBrowser(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome auf Android');
    expect(
      describeBrowser('Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0'),
    ).toBe('Firefox auf Windows');
    expect(describeBrowser(undefined)).toBeNull();
  });
});
