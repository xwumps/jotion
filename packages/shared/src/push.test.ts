import { describe, expect, it } from 'vitest';
import { isAllowedPushEndpoint, pushSubscriptionSchema } from './contracts-comments';

describe('Web Push', () => {
  it('erlaubt nur bekannte Push-Dienste über https', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/QGx')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(
      true,
    );
    expect(isAllowedPushEndpoint('https://wns2-db5p.notify.windows.com/w/?token=x')).toBe(true);
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://evil.example.com/fcm.googleapis.com')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.example.com/')).toBe(false);
    expect(isAllowedPushEndpoint('https://localhost/')).toBe(false);
    expect(isAllowedPushEndpoint('https://user@fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedPushEndpoint('kein url')).toBe(false);
  });
  it('prüft das Abo', () => {
    const ok = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      expirationTime: null,
      keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
    };
    expect(pushSubscriptionSchema.parse(ok)).toEqual({
      endpoint: ok.endpoint,
      keys: ok.keys,
    });
    expect(() =>
      pushSubscriptionSchema.parse({ ...ok, endpoint: 'https://127.0.0.1/x' }),
    ).toThrow();
  });
});
