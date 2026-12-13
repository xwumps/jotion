import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** 1.3.6: Web Push: Schlüssel, Abos je Gerät, nur bekannte Push-Dienste. */
let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
let member: Client;

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  await db.systemSetting.deleteMany({ where: { key: 'webpush' } });
  const o = await setupOwner(app);
  owner = o.client;
  member = (await addMember(app, owner, o.workspaceId, 'member@test.local')).client;
});

const sub = (endpoint = 'https://fcm.googleapis.com/fcm/send/geraet-1') => ({
  endpoint,
  expirationTime: null,
  keys: { p256dh: `B${'x'.repeat(86)}`, auth: 'a'.repeat(22) },
});

describe('Web Push', () => {
  it('erzeugt den Schlüssel einmal und speichert den privaten Teil verschlüsselt', async () => {
    const a = await owner.get('/api/push/key');
    expect(a.status).toBe(200);
    expect(a.body.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    const b = await member.get('/api/push/key');
    expect(b.body.publicKey).toBe(a.body.publicKey);
    const row = await db.systemSetting.findUnique({ where: { key: 'webpush' } });
    expect((row!.value as { privateKey: string }).privateKey).toMatch(/^v1:/);
  });

  it('Abo anlegen, wechselt bei neuer Anmeldung den Nutzer, abmelden nur das eigene', async () => {
    expect((await owner.post('/api/push/subscriptions', sub())).status).toBe(204);
    expect(await db.pushSubscription.count()).toBe(1);
    // Gleiches Gerät, anderer Nutzer: das Abo gehört danach ihm
    await member.post('/api/push/subscriptions', sub());
    const s = await db.pushSubscription.findFirstOrThrow();
    const m = await db.user.findFirstOrThrow({ where: { email: 'member@test.local' } });
    expect(s.userId).toBe(m.id);
    // Fremdes Abo lässt sich nicht abmelden
    await owner.del('/api/push/subscriptions', { endpoint: sub().endpoint });
    expect(await db.pushSubscription.count()).toBe(1);
    await member.del('/api/push/subscriptions', { endpoint: sub().endpoint });
    expect(await db.pushSubscription.count()).toBe(0);
  });

  it('lehnt unbekannte Push-Dienste ab', async () => {
    for (const endpoint of [
      'https://127.0.0.1/push',
      'http://fcm.googleapis.com/x',
      'https://intranet.local/fcm',
    ])
      expect((await owner.post('/api/push/subscriptions', sub(endpoint))).status).toBe(422);
    expect(await db.pushSubscription.count()).toBe(0);
  });
});
