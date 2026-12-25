/** Zuhause: Geräte aus Home Assistant anzeigen und bedienen, persönlich je Nutzer. */
import { z } from 'zod';

/**
 * Welche Aktionen Jotion je Geräteart überhaupt kennt. Alles andere lässt sich nicht aufrufen.
 * Leere Listen: nur anzeigen (Schlösser und Alarmanlagen mit Absicht).
 */
export const SMART_ACTIONS = {
  light: ['on', 'off', 'brightness'],
  switch: ['on', 'off'],
  input_boolean: ['on', 'off'],
  fan: ['on', 'off'],
  scene: ['on'],
  script: ['on'],
  cover: ['open', 'close', 'stop', 'position'],
  climate: ['temperature'],
  media_player: ['play', 'pause', 'previous', 'next', 'volume'],
  sensor: [],
  binary_sensor: [],
  weather: [],
  person: [],
  lock: [],
  alarm_control_panel: [],
} as const satisfies Record<string, readonly string[]>;
export type SmartDomain = keyof typeof SMART_ACTIONS;
export const SMART_DOMAINS = Object.keys(SMART_ACTIONS) as SmartDomain[];
export type SmartAction = (typeof SMART_ACTIONS)[SmartDomain][number];
export const SMART_ENTITIES_MAX = 100;

export const smartDomain = (id: string): SmartDomain | null => {
  const d = id.split('.')[0]!;
  return Object.hasOwn(SMART_ACTIONS, d) ? (d as SmartDomain) : null;
};

/** Kennung wie in Home Assistant, z. B. light.schreibtisch; nur bekannte Arten */
export const smartEntityId = z
  .string()
  .max(255)
  .regex(/^[a-z_]+\.[a-z0-9_]+$/)
  .refine((v) => smartDomain(v) !== null, 'Art wird nicht unterstützt');

export const connectSmartHomeSchema = z.union([
  z
    .object({
      url: z.string().trim().min(1).max(500),
      /** Langlebiges Zugangstoken aus dem Profil in Home Assistant */
      token: z
        .string()
        .trim()
        .regex(/^[\w.~+/=-]{8,2000}$/, 'Kein gültiges Token'),
    })
    .strict(),
  /** Jotion läuft als App in Home Assistant: Zugang über den Supervisor, nur für Admins */
  z.object({ supervisor: z.literal(true) }).strict(),
]);
export type ConnectSmartHomeInput = z.input<typeof connectSmartHomeSchema>;

/** Auswahl in der eigenen Reihenfolge; ersetzt die bisherige */
export const smartSelectionSchema = z
  .object({
    entities: z
      .array(z.object({ id: smartEntityId, favorite: z.boolean().default(false) }).strict())
      .max(SMART_ENTITIES_MAX)
      .refine((l) => new Set(l.map((e) => e.id)).size === l.length, 'Doppelte Einträge'),
  })
  .strict();
export type SmartSelectionInput = z.input<typeof smartSelectionSchema>;

const value = z.number().min(-100).max(300);
export const smartActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.enum(['on', 'off', 'open', 'close', 'stop', 'play', 'pause', 'previous', 'next']),
    })
    .strict(),
  z
    .object({
      action: z.enum(['brightness', 'position', 'volume']),
      value: z.number().int().min(0).max(100),
    })
    .strict(),
  z.object({ action: z.literal('temperature'), value }).strict(),
]);
export type SmartActionInput = z.output<typeof smartActionSchema>;

export const SMART_FOCUS_EVENTS = ['start', 'end'] as const;
export type SmartFocusEvent = (typeof SMART_FOCUS_EVENTS)[number];
const focusTarget = smartEntityId
  .refine((v) => /^(scene|script)\./.test(v), 'Nur Szenen und Skripte')
  .nullable();
/** Szene oder Skript zum Beginn und Ende einer Fokus-Phase */
export const smartFocusSchema = z.object({ start: focusTarget, end: focusTarget }).strict();
export type SmartFocus = z.output<typeof smartFocusSchema>;
export const runSmartFocusSchema = z.object({ event: z.enum(SMART_FOCUS_EVENTS) }).strict();

/**
 * Warum Home Assistant nicht antwortet: Token ungültig, Adresse nicht freigegeben
 * (JOTION_SSRF_ALLOWLIST), nicht erreichbar oder Anfrage abgelehnt.
 */
export type SmartHomeProblem = 'auth' | 'blocked' | 'unreachable' | 'failed';

export interface SmartEntityDto {
  id: string;
  domain: SmartDomain;
  name: string;
  area: string | null;
  favorite: boolean;
  /** Zustand aus Home Assistant; "unavailable", wenn es das Gerät gerade nicht gibt */
  state: string;
  /** Letzte Änderung (ISO) */
  since: string | null;
  /** Was sich an diesem Gerät bedienen lässt */
  actions: SmartAction[];
  deviceClass: string | null;
  unit: string | null;
  /** Helligkeit, Öffnung oder Lautstärke in Prozent */
  level: number | null;
  /** Gemessene Temperatur (Thermostat, Wetter) */
  temperature: number | null;
  humidity: number | null;
  target: number | null;
  min: number | null;
  max: number | null;
  step: number | null;
  /** Medien: Titel und Interpret */
  media: string | null;
}

export interface SmartHomeDto {
  connected: boolean;
  kind: 'token' | 'supervisor' | null;
  url: string | null;
  /** Verbinden ohne Token möglich (Home-Assistant-App und Admin) */
  supervisor: boolean;
  problem: SmartHomeProblem | null;
  entities: SmartEntityDto[];
  focus: SmartFocus;
}

export interface SmartCatalogDto {
  entities: { id: string; domain: SmartDomain; name: string; area: string | null }[];
  /** false: Das Token gehört keinem Admin, Home Assistant verrät dann keine Räume */
  rooms: boolean;
}

/** Verlauf der letzten 24 Stunden: je Sensor Werte in gleichen Abständen */
export type SmartHistoryDto = Record<string, number[]>;
