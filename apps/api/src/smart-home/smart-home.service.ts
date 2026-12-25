import { Inject, Injectable } from '@nestjs/common';
import type { SmartHomeConnection } from '@jotion/db';
import {
  endpointsFromEnv,
  HomeAssistantClient,
  homeAssistantOrigin,
  SafeHttpClient,
  SecretBox,
  smartCall,
  smartEntity,
  SmartHomeError,
  type HaState,
} from '@jotion/integrations';
import {
  connectSmartHomeSchema,
  runSmartFocusSchema,
  smartActionSchema,
  smartDomain,
  smartFocusSchema,
  smartSelectionSchema,
  type SmartActionInput,
  type SmartCatalogDto,
  type SmartHistoryDto,
  type SmartHomeDto,
  type SmartHomeProblem,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';

const MESSAGE: Record<SmartHomeProblem, string> = {
  auth: 'Home Assistant lehnt das Token ab',
  blocked: 'Diese Adresse ist auf dem Server nicht freigegeben (JOTION_SSRF_ALLOWLIST)',
  unreachable: 'Home Assistant ist nicht erreichbar',
  failed: 'Home Assistant hat die Anfrage nicht ausgeführt',
};
const secretContext = (userId: string) => `smart-home:${userId}`;
const HTTP = {
  userAgent: 'Jotion',
  timeoutMs: 8_000,
  maxBytes: 16 * 1024 * 1024,
  // Eine Weiterleitung führt nie zur API, nur zu Anmeldeseiten oder fremden Zielen
  maxRedirects: 0,
};

/**
 * App „Zuhause“: jede Person verbindet ihr eigenes Home Assistant und wählt Geräte aus. Jotion
 * führt nur feste Aktionen aus (smartCall) und nur an ausgewählten Geräten.
 */
@Injectable()
export class SmartHomeService {
  private readonly box: SecretBox;
  private readonly http: SafeHttpClient;
  private readonly supervisorUrl: string;
  private readonly supervisorHttp: SafeHttpClient;

  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: RateLimitService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {
    this.box = new SecretBox(env.JOTION_MASTER_KEY, env.JOTION_MASTER_KEY_PREVIOUS);
    this.http = new SafeHttpClient({ ...HTTP, allowlist: env.JOTION_SSRF_ALLOWLIST });
    // Feste Adresse des Supervisors; nur dieser Client darf sie erreichen
    this.supervisorUrl = endpointsFromEnv(env)?.supervisor ?? 'http://supervisor/core';
    this.supervisorHttp = new SafeHttpClient({
      ...HTTP,
      allowlist: [new URL(this.supervisorUrl).hostname],
    });
  }

  private get db() {
    return this.prisma.client;
  }

  private hasSupervisor(user: AuthUser): boolean {
    return (
      !!user.isAdmin &&
      this.env.JOTION_DEPLOYMENT === 'homeassistant' &&
      !!this.env.SUPERVISOR_TOKEN
    );
  }

  // ---------------------------------------------------------------- Verbindung

  private client(user: AuthUser, c: Pick<SmartHomeConnection, 'kind' | 'url' | 'secret'>) {
    if (c.kind === 'supervisor') {
      // Bei jedem Aufruf prüfen: Wer kein Admin mehr ist, verliert den Zugang
      if (!this.hasSupervisor(user)) throw new SmartHomeError('auth');
      return new HomeAssistantClient(
        this.supervisorHttp,
        this.supervisorUrl,
        this.env.SUPERVISOR_TOKEN,
      );
    }
    let token: string;
    try {
      token = this.box.decrypt(c.secret ?? '', secretContext(user.id));
    } catch {
      throw new SmartHomeError('auth');
    }
    return new HomeAssistantClient(this.http, c.url, token);
  }

  /** Anfrage ausführen, außer Home Assistant hat das Token schon abgelehnt */
  private async run<T>(
    user: AuthUser,
    c: SmartHomeConnection,
    fn: (ha: HomeAssistantClient) => Promise<T>,
  ): Promise<T> {
    if (c.denied) throw new SmartHomeError('auth');
    return fn(this.client(user, c));
  }

  /**
   * Alle Zustände. Lehnt Home Assistant hier ab, taugt das Token nicht mehr (bei einzelnen
   * Geräten können auch nur Rechte fehlen): merken und nicht weiter damit anfragen.
   */
  private states(user: AuthUser, c: SmartHomeConnection): Promise<HaState[]> {
    return this.run(user, c, async (ha) => {
      let { secret } = c;
      if (secret && this.box.needsRotation(secret)) {
        const next = this.box.rotate(secret, secretContext(user.id));
        await this.db.smartHomeConnection.updateMany({
          where: { userId: user.id, secret },
          data: { secret: next },
        });
        secret = next;
      }
      try {
        return await ha.states();
      } catch (err) {
        if (err instanceof SmartHomeError && err.reason === 'auth')
          await this.db.smartHomeConnection.updateMany({
            where: { userId: user.id, secret },
            data: { denied: true },
          });
        throw err;
      }
    });
  }

  /** Fehler von Home Assistant als Antwort mit Grund, den die Oberfläche übersetzt */
  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof SmartHomeError)
        throw new AppError('bad_request', MESSAGE[err.reason], { reason: err.reason });
      throw err;
    }
  }

  private async require(user: AuthUser): Promise<SmartHomeConnection> {
    const c = await this.db.smartHomeConnection.findUnique({ where: { userId: user.id } });
    if (!c) throw notFound('Verbindung');
    return c;
  }

  async connect(user: AuthUser, body: unknown): Promise<void> {
    const input = parse(connectSmartHomeSchema, body);
    await this.limits.hit(`smart-home:connect:${user.id}`, 10, 60);
    let data: Pick<SmartHomeConnection, 'kind' | 'url' | 'secret'>;
    if ('supervisor' in input) {
      if (!this.hasSupervisor(user)) throw forbidden();
      data = { kind: 'supervisor', url: this.supervisorUrl, secret: null };
    } else {
      const url = homeAssistantOrigin(input.url);
      if (!url) throw new AppError('validation_failed', 'Ungültige Adresse');
      data = { kind: 'token', url, secret: this.box.encrypt(input.token, secretContext(user.id)) };
    }
    await this.guard(() => this.client(user, data).states());
    const fresh = { ...data, denied: false, rooms: true };
    await this.db.smartHomeConnection.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...fresh },
      update: fresh,
    });
  }

  async disconnect(user: AuthUser): Promise<void> {
    await this.db.smartHomeConnection.deleteMany({ where: { userId: user.id } });
  }

  // ---------------------------------------------------------------- Anzeigen

  async get(user: AuthUser): Promise<SmartHomeDto> {
    const c = await this.db.smartHomeConnection.findUnique({
      where: { userId: user.id },
      include: { entities: { orderBy: [{ position: 'asc' }, { entityId: 'asc' }] } },
    });
    const supervisor = this.hasSupervisor(user);
    if (!c)
      return {
        connected: false,
        kind: null,
        url: null,
        supervisor,
        problem: null,
        entities: [],
        focus: { start: null, end: null },
      };
    let states = new Map<string, HaState>();
    let problem: SmartHomeProblem | null = c.denied ? 'auth' : null;
    // Ohne Auswahl gibt es nichts abzufragen
    if (!problem && c.entities.length) {
      await this.limits.hit(`smart-home:read:${user.id}`, 240, 60);
      try {
        const list = await this.states(user, c);
        states = new Map(list.map((s) => [s.entity_id, s]));
      } catch (err) {
        if (!(err instanceof SmartHomeError)) throw err;
        problem = err.reason;
      }
    }
    return {
      connected: true,
      kind: c.kind === 'supervisor' ? 'supervisor' : 'token',
      url: c.kind === 'supervisor' ? null : c.url,
      supervisor,
      problem,
      entities: c.entities.map((e) =>
        smartEntity(
          states.get(e.entityId) ?? {
            entity_id: e.entityId,
            state: 'unavailable',
            attributes: {},
          },
          e,
        ),
      ),
      focus: { start: c.focusStart, end: c.focusEnd },
    };
  }

  async history(user: AuthUser): Promise<SmartHistoryDto> {
    const c = await this.require(user);
    const rows = await this.db.smartHomeEntity.findMany({
      where: { userId: user.id, entityId: { startsWith: 'sensor.' } },
    });
    if (!rows.length) return {};
    await this.limits.hit(`smart-home:read:${user.id}`, 240, 60);
    const since = new Date(Date.now() - 24 * 3_600_000);
    const ids = rows.map((r) => r.entityId);
    return this.guard(() => this.run(user, c, (ha) => ha.history(ids, since, 48)));
  }

  // ---------------------------------------------------------------- Auswählen

  private async loadCatalog(user: AuthUser, c: SmartHomeConnection): Promise<SmartCatalogDto> {
    const states = await this.states(user, c);
    let areas: Map<string, string> | null = null;
    if (c.rooms)
      try {
        areas = await this.client(user, c).areas();
      } catch (err) {
        if (!(err instanceof SmartHomeError)) throw err;
        // Kein Admin-Konto: nicht noch einmal fragen, Home Assistant zählt es als Fehlanmeldung
        if (err.reason === 'auth')
          await this.db.smartHomeConnection.update({
            where: { userId: user.id },
            data: { rooms: false },
          });
      }
    const entities = states
      .flatMap((s) => {
        const domain = smartDomain(s.entity_id);
        if (!domain) return [];
        const name = s.attributes.friendly_name;
        return {
          id: s.entity_id,
          domain,
          name: typeof name === 'string' && name ? name : s.entity_id,
          area: areas?.get(s.entity_id) ?? null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return { entities, rooms: areas !== null };
  }

  async catalog(user: AuthUser): Promise<SmartCatalogDto> {
    const c = await this.require(user);
    await this.limits.hit(`smart-home:catalog:${user.id}`, 30, 60);
    return this.guard(() => this.loadCatalog(user, c));
  }

  async select(user: AuthUser, body: unknown): Promise<void> {
    const { entities } = parse(smartSelectionSchema, body);
    const c = await this.require(user);
    const known = new Map<string, { name: string; area: string | null }>(
      (await this.db.smartHomeEntity.findMany({ where: { userId: user.id } })).map((e) => [
        e.entityId,
        e,
      ]),
    );
    // Neue Geräte müssen in Home Assistant existieren; dabei Namen und Räume auffrischen
    if (entities.some((e) => !known.has(e.id))) {
      await this.limits.hit(`smart-home:catalog:${user.id}`, 30, 60);
      const catalog = await this.guard(() => this.loadCatalog(user, c));
      for (const e of catalog.entities)
        known.set(e.id, catalog.rooms ? e : { ...e, area: known.get(e.id)?.area ?? null });
      if (entities.some((e) => !known.has(e.id)))
        throw new AppError('validation_failed', 'Gerät gibt es in Home Assistant nicht');
    }
    const kept = (id: string | null) => (entities.some((e) => e.id === id) ? id : null);
    await this.db.$transaction([
      // Zuerst: sperrt die Verbindung, damit sich gleichzeitige Änderungen nicht überkreuzen
      this.db.smartHomeConnection.update({
        where: { userId: user.id },
        data: { focusStart: kept(c.focusStart), focusEnd: kept(c.focusEnd) },
      }),
      this.db.smartHomeEntity.deleteMany({ where: { userId: user.id } }),
      this.db.smartHomeEntity.createMany({
        data: entities.map((e, position) => {
          const { name, area } = known.get(e.id)!;
          return {
            userId: user.id,
            entityId: e.id,
            position,
            favorite: e.favorite,
            name,
            area,
          };
        }),
      }),
    ]);
  }

  // ---------------------------------------------------------------- Bedienen

  private async perform(
    user: AuthUser,
    c: SmartHomeConnection,
    entityId: string,
    input: SmartActionInput,
  ): Promise<void> {
    const selected = await this.db.smartHomeEntity.findUnique({
      where: { userId_entityId: { userId: user.id, entityId } },
    });
    if (!selected) throw notFound('Gerät');
    await this.limits.hit(`smart-home:act:${user.id}`, 120, 60);
    await this.guard(() =>
      this.run(user, c, async (ha) => {
        // Der aktuelle Zustand entscheidet, was erlaubt ist (Garagentor, Grenzen der Heizung)
        const call = smartCall(await ha.state(entityId), input);
        if (!call) throw forbidden('Diese Aktion ist hier nicht erlaubt');
        await ha.service(call.domain, call.service, call.data);
      }),
    );
  }

  async act(user: AuthUser, entityId: string, body: unknown): Promise<void> {
    const input = parse(smartActionSchema, body);
    await this.perform(user, await this.require(user), entityId, input);
  }

  async setFocus(user: AuthUser, body: unknown): Promise<void> {
    const { start, end } = parse(smartFocusSchema, body);
    await this.require(user);
    const ids = [...new Set([start, end].filter((x) => x !== null))];
    const found = await this.db.smartHomeEntity.count({
      where: { userId: user.id, entityId: { in: ids } },
    });
    if (found !== ids.length) throw notFound('Gerät');
    await this.db.smartHomeConnection.update({
      where: { userId: user.id },
      data: { focusStart: start, focusEnd: end },
    });
  }

  async runFocus(user: AuthUser, body: unknown): Promise<void> {
    const { event } = parse(runSmartFocusSchema, body);
    const c = await this.db.smartHomeConnection.findUnique({ where: { userId: user.id } });
    const target = event === 'start' ? c?.focusStart : c?.focusEnd;
    if (c && target) await this.perform(user, c, target, { action: 'on' });
  }
}
