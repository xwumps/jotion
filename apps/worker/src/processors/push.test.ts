import { randomBytes } from 'node:crypto';
import { createPrismaClient } from '@jotion/db';
import { SecretBox } from '@jotion/integrations';
import { afterAll, describe, expect, it } from 'vitest';
import { createPushSender, type PushTransport } from './push';

// Läuft gegen DATABASE_URL (Testdatenbank). Legt eigene Daten an und räumt sie auf.
const db = createPrismaClient();
afterAll(() => db.$disconnect());

describe('Web Push', () => {
  it('schickt an alle Geräte, löscht abgelaufene Abos, nur bekannte Dienste', async () => {
    const masterKey = randomBytes(32).toString('base64');
    const box = new SecretBox(masterKey);
    await db.systemSetting.deleteMany({ where: { key: 'webpush' } });
    await db.systemSetting.create({
      data: {
        key: 'webpush',
        value: { publicKey: 'PUB', privateKey: box.encrypt('PRIV', 'webpush:vapid') },
      },
    });
    const user = await db.user.create({
      data: { email: `p-${Date.now()}@test.local`, name: 'P', passwordHash: 'x' },
    });
    const mk = (endpoint: string) =>
      db.pushSubscription.create({
        data: { userId: user.id, endpoint, p256dh: 'k', auth: 'a' },
      });
    await mk(`https://fcm.googleapis.com/fcm/send/ok-${user.id}`);
    await mk(`https://web.push.apple.com/gone-${user.id}`);
    await mk(`https://intranet.local/alt-${user.id}`);

    const calls: { endpoint: string; payload: string; key: string }[] = [];
    const transport: PushTransport = async (sub, payload, vapid) => {
      calls.push({ endpoint: sub.endpoint, payload, key: vapid.privateKey });
      if (sub.endpoint.includes('gone')) throw Object.assign(new Error('weg'), { statusCode: 410 });
      return { statusCode: 201 };
    };
    const send = createPushSender(
      db,
      { masterKey, subject: 'https://jotion.example.com' },
      transport,
    );
    const ok = await send(user.id, {
      title: 'Erinnerung: Zahnarzt',
      body: 'Fällig',
      url: '/w/x/p/y',
    });

    expect(ok).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.key === 'PRIV')).toBe(true);
    expect(JSON.parse(calls[0]!.payload)).toMatchObject({ title: 'Erinnerung: Zahnarzt' });
    const left = await db.pushSubscription.findMany({ where: { userId: user.id } });
    expect(left.map((s) => s.endpoint).sort()).toEqual(
      [
        `https://fcm.googleapis.com/fcm/send/ok-${user.id}`,
        `https://intranet.local/alt-${user.id}`,
      ].sort(),
    );

    await db.user.delete({ where: { id: user.id } });
    await db.systemSetting.deleteMany({ where: { key: 'webpush' } });
  });
});
