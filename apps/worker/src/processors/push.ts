import type { PrismaClient } from '@jotion/db';
import { SecretBox } from '@jotion/integrations';
import { isAllowedPushEndpoint, type PushMessage } from '@jotion/shared';
import webpush from 'web-push';
import { logger } from '../logger';

/** Wie in der API (push.service.ts) */
const WEBPUSH_SETTING = 'webpush';
const WEBPUSH_CONTEXT = 'webpush:vapid';

export type PushSender = (userId: string, message: PushMessage) => Promise<number>;

/** Versand an einen Push-Dienst; in Tests ersetzbar */
export type PushTransport = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  vapid: { subject: string; publicKey: string; privateKey: string },
) => Promise<{ statusCode: number }>;

const defaultTransport: PushTransport = (sub, payload, vapid) =>
  webpush.sendNotification(sub, payload, {
    vapidDetails: vapid,
    TTL: 24 * 60 * 60,
    urgency: 'high',
    timeout: 10_000,
  });

/**
 * 1.3.6: Push an alle Geräte eines Nutzers. Ohne Schlüssel (noch nie ein Abo) passiert nichts.
 * Abgelaufene Abos (404/410) werden gelöscht. Liefert die Zahl erfolgreicher Zustellungen.
 */
export function createPushSender(
  db: PrismaClient,
  opts: { masterKey: string; previousKeys?: string[]; subject: string },
  transport: PushTransport = defaultTransport,
): PushSender {
  const box = new SecretBox(opts.masterKey, opts.previousKeys ?? []);
  return async (userId, message) => {
    const subs = await db.pushSubscription.findMany({ where: { userId } });
    if (!subs.length) return 0;
    const row = await db.systemSetting.findUnique({ where: { key: WEBPUSH_SETTING } });
    if (!row) return 0;
    const v = row.value as { publicKey: string; privateKey: string };
    const vapid = {
      subject: opts.subject,
      publicKey: v.publicKey,
      privateKey: box.decrypt(v.privateKey, WEBPUSH_CONTEXT),
    };
    const payload = JSON.stringify(message);
    let ok = 0;
    for (const s of subs) {
      // Doppelt abgesichert: auch alte Einträge nur an bekannte Push-Dienste
      if (!isAllowedPushEndpoint(s.endpoint)) continue;
      try {
        await transport(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          vapid,
        );
        ok++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410)
          await db.pushSubscription.deleteMany({ where: { id: s.id } });
        else logger.warn({ status, err: (err as Error).message }, 'Push fehlgeschlagen');
      }
    }
    return ok;
  };
}
