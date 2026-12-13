import { Inject, Injectable } from '@nestjs/common';
import { SecretBox } from '@jotion/integrations';
import type { PushKeyDto, PushSubscriptionInput } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import webpush from 'web-push';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';

/** Schlüssel in system_settings; der private Teil liegt verschlüsselt (JOTION_MASTER_KEY). */
export const WEBPUSH_SETTING = 'webpush';
export const WEBPUSH_CONTEXT = 'webpush:vapid';

/**
 * 1.3.6: Web Push. Die VAPID-Schlüssel erzeugt der Server beim ersten Bedarf selbst, es ist
 * nichts einzurichten. Abos gehören dem angemeldeten Nutzer; ein Gerät hat genau ein Abo.
 */
@Injectable()
export class PushService {
  private readonly box: SecretBox;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.box = new SecretBox(env.JOTION_MASTER_KEY, env.JOTION_MASTER_KEY_PREVIOUS);
  }

  async publicKey(): Promise<PushKeyDto> {
    const read = () =>
      this.prisma.client.systemSetting.findUnique({ where: { key: WEBPUSH_SETTING } });
    let row = await read();
    if (!row) {
      const keys = webpush.generateVAPIDKeys();
      // Gleichzeitige Anfragen: nur der erste Eintrag zählt
      await this.prisma.client.systemSetting.createMany({
        data: [
          {
            key: WEBPUSH_SETTING,
            value: {
              publicKey: keys.publicKey,
              privateKey: this.box.encrypt(keys.privateKey, WEBPUSH_CONTEXT),
            },
          },
        ],
        skipDuplicates: true,
      });
      row = await read();
    }
    return { publicKey: (row!.value as { publicKey: string }).publicKey };
  }

  async subscribe(user: AuthUser, input: PushSubscriptionInput): Promise<void> {
    const data = {
      userId: user.id,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    };
    // Ein Gerät, das sich neu anmeldet, gehört danach dem neuen Nutzer
    await this.prisma.client.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { endpoint: input.endpoint, ...data },
      update: data,
    });
  }

  async unsubscribe(user: AuthUser, endpoint: string): Promise<void> {
    await this.prisma.client.pushSubscription.deleteMany({
      where: { endpoint, userId: user.id },
    });
  }
}
