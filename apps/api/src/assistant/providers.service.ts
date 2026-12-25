import { Inject, Injectable } from '@nestjs/common';
import type { AiProvider } from '@jotion/db';
import { SecretBox } from '@jotion/integrations';
import { dayInZone } from '@jotion/query';
import {
  AI_DAILY_LIMIT_DEFAULT,
  AI_DEFAULT_URLS,
  aiModelsSchema,
  aiProviderSchema,
  aiSharedProviderSchema,
  type AiErrorReason,
  type AiProviderDto,
  type AiProviderKind,
  type AiSharedProviderDto,
  type AiStatusDto,
  type AiTargetDto,
  type ErrorCode,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError, forbidden } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';
import { AiProviderClient, ProviderError, type ProviderConfig } from './provider';

/** Fehler vor dem Start der Antwort; die Oberfläche übersetzt den Grund */
const CODES: Partial<Record<AiErrorReason, ErrorCode>> = {
  notConfigured: 'conflict',
  dailyLimit: 'rate_limited',
  tooLong: 'payload_too_large',
};
export const aiError = (reason: AiErrorReason, message: string) =>
  new AppError(CODES[reason] ?? 'bad_request', message, { reason });

type Connection = { kind: AiProviderKind; baseUrl?: string; apiKey?: string };

/**
 * KI-Anbieter: der eigene einer Person oder der von Admins für alle hinterlegte (mit Tageslimit).
 * Der Schlüssel liegt verschlüsselt in der Datenbank und verlässt den Server nur zum Anbieter.
 */
@Injectable()
export class AiProvidersService {
  readonly client: AiProviderClient;
  private readonly box: SecretBox;

  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: RateLimitService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {
    this.box = new SecretBox(env.JOTION_MASTER_KEY, env.JOTION_MASTER_KEY_PREVIOUS);
    this.client = new AiProviderClient(env.JOTION_SSRF_ALLOWLIST);
  }

  async status(user: AuthUser): Promise<AiStatusDto> {
    const [own, shared, usage] = await Promise.all([
      this.find(user.id),
      this.find(null),
      this.prisma.client.aiUsage.findUnique({
        where: { userId_day: { userId: user.id, day: this.today() } },
      }),
    ]);
    const row = own ?? shared;
    return {
      own: own && providerDto(own),
      shared: shared && {
        ...target(shared),
        dailyLimit: shared.dailyLimit ?? AI_DAILY_LIMIT_DEFAULT,
        usedToday: usage?.requests ?? 0,
      },
      active: row && target(row),
    };
  }

  async saveOwn(user: AuthUser, body: unknown): Promise<AiProviderDto> {
    const input = parse(aiProviderSchema, body);
    const data = { model: input.model, ...(await this.connection(user.id, input)) };
    return providerDto(
      await this.prisma.client.aiProvider.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data },
        update: data,
      }),
    );
  }

  async removeOwn(user: AuthUser): Promise<void> {
    await this.prisma.client.aiProvider.deleteMany({ where: { userId: user.id } });
  }

  async shared(user: AuthUser): Promise<{ provider: AiSharedProviderDto | null }> {
    this.requireAdmin(user);
    const row = await this.find(null);
    return { provider: row && sharedDto(row) };
  }

  async saveShared(user: AuthUser, body: unknown): Promise<{ provider: AiSharedProviderDto }> {
    this.requireAdmin(user);
    const input = parse(aiSharedProviderSchema, body);
    const data = {
      model: input.model,
      dailyLimit: input.dailyLimit,
      ...(await this.connection(null, input)),
    };
    const old = await this.find(null);
    const row = old
      ? await this.prisma.client.aiProvider.update({ where: { id: old.id }, data })
      : await this.prisma.client.aiProvider.create({ data });
    return { provider: sharedDto(row) };
  }

  async removeShared(user: AuthUser): Promise<void> {
    this.requireAdmin(user);
    await this.prisma.client.aiProvider.deleteMany({ where: { userId: null } });
  }

  /** Modelle laden, prüft nebenbei Adresse und Schlüssel */
  async models(user: AuthUser, body: unknown): Promise<{ models: string[] }> {
    const { shared, ...input } = parse(aiModelsSchema, body);
    if (shared) this.requireAdmin(user);
    await this.limits.hit(`ai-models:${user.id}`, 30, 300);
    const c = await this.connection(shared ? null : user.id, input);
    try {
      const models = await this.client.models({
        kind: input.kind,
        baseUrl: c.baseUrl,
        key: this.decrypt(shared ? null : user.id, c.secret),
      });
      return { models };
    } catch (e) {
      if (e instanceof ProviderError) throw aiError(e.reason, e.message);
      throw e;
    }
  }

  /**
   * Anbieter für eine Anfrage. Beim Anbieter für alle zählt sie gegen das Tageslimit; refund nimmt
   * sie zurück, wenn gar nichts zurückkam.
   */
  async acquire(user: AuthUser): Promise<{ config: ProviderConfig; refund: () => Promise<void> }> {
    const row = (await this.find(user.id)) ?? (await this.find(null));
    if (!row) throw aiError('notConfigured', 'Es ist kein KI-Anbieter eingerichtet');
    await this.limits.hit(`ai:${user.id}`, 20, 60);
    let refund = async () => {};
    if (!row.userId) {
      const day = this.today();
      const limit = row.dailyLimit ?? AI_DAILY_LIMIT_DEFAULT;
      const used = await this.prisma.client.$executeRaw`
        INSERT INTO ai_usage AS u (user_id, day, requests) VALUES (${user.id}::uuid, ${day}::date, 1)
        ON CONFLICT (user_id, day) DO UPDATE SET requests = u.requests + 1 WHERE u.requests < ${limit}`;
      if (!used) throw aiError('dailyLimit', 'Das Tageslimit für den KI-Anbieter ist erreicht');
      refund = async () => {
        await this.prisma.client.aiUsage.updateMany({
          where: { userId: user.id, day, requests: { gt: 0 } },
          data: { requests: { decrement: 1 } },
        });
      };
    }
    return {
      config: {
        kind: row.kind as AiProviderKind,
        baseUrl: row.baseUrl,
        key: this.decrypt(row.userId, row.secret),
        model: row.model,
      },
      refund,
    };
  }

  /** Heutiger Kalendertag des Servers */
  day(): string {
    return dayInZone(Date.now(), this.env.JOTION_TIMEZONE);
  }

  // -------------------------------------------------------------- Helfer

  private find(userId: string | null): Promise<AiProvider | null> {
    return this.prisma.client.aiProvider.findFirst({ where: { userId } });
  }

  private requireAdmin(user: AuthUser): void {
    if (!user.isAdmin) throw forbidden('Nur für Admins des Servers');
  }

  private today(): Date {
    return new Date(`${this.day()}T00:00:00Z`);
  }

  /** Adresse und verschlüsselter Schlüssel; der gespeicherte gilt nur für dieselbe Adresse */
  private async connection(userId: string | null, input: Connection) {
    const baseUrl = input.baseUrl ?? AI_DEFAULT_URLS[input.kind];
    let secret: string | null = null;
    if (input.apiKey) secret = this.box.encrypt(input.apiKey, context(userId));
    else if (input.apiKey === undefined) {
      const old = await this.find(userId);
      if (old?.kind === input.kind && old.baseUrl === baseUrl) secret = old.secret;
    }
    if (!secret && input.kind === 'anthropic')
      throw aiError('key', 'Bitte einen Schlüssel eintragen');
    return { kind: input.kind, baseUrl, secret };
  }

  private decrypt(userId: string | null, secret: string | null): string | null {
    if (!secret) return null;
    try {
      return this.box.decrypt(secret, context(userId));
    } catch {
      throw aiError('key', 'Der gespeicherte Schlüssel ist nicht mehr lesbar, bitte neu eintragen');
    }
  }
}

const context = (userId: string | null) => `ai-provider:${userId ?? 'shared'}`;

const target = (r: AiProvider): AiTargetDto => ({
  kind: r.kind as AiProviderKind,
  host: new URL(r.baseUrl).host,
  model: r.model,
});
const providerDto = (r: AiProvider): AiProviderDto => ({
  kind: r.kind as AiProviderKind,
  baseUrl: r.baseUrl,
  model: r.model,
  hasKey: !!r.secret,
});
const sharedDto = (r: AiProvider): AiSharedProviderDto => ({
  ...providerDto(r),
  dailyLimit: r.dailyLimit ?? AI_DAILY_LIMIT_DEFAULT,
});
