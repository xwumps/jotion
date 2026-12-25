import { z } from 'zod';
import type { PageIcon } from './contracts';

/** Phase 10: Zugriffsstufen, Teilen, Lese-Links. */

export const PERMISSION_LEVELS = ['full', 'edit', 'interact', 'comment', 'view', 'none'] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

/** Rang für Vergleiche ("mindestens bearbeiten") */
export const LEVEL_RANK: Record<PermissionLevel, number> = {
  none: 0,
  view: 1,
  comment: 2,
  /** 1.3.9: abhaken, vorhandene Optionen wählen, Knöpfe drücken (kein Text, nichts Neues) */
  interact: 3,
  edit: 4,
  full: 5,
};

export const atLeastLevel = (level: PermissionLevel, required: PermissionLevel) =>
  LEVEL_RANK[level] >= LEVEL_RANK[required];

export const setPermissionSchema = z
  .object({
    /** Mitglied; null = alle Mitglieder des Workspace (nur Team-Seiten) */
    userId: z.uuid().nullable(),
    /** null entfernt die Angabe (dann gilt die geerbte Stufe) */
    level: z.enum(PERMISSION_LEVELS).nullable(),
  })
  .strict();

export interface PermissionEntryDto {
  userId: string | null;
  name: string | null;
  email: string | null;
  level: PermissionLevel;
  /** Seite, auf der die Angabe steht (bei geerbten die Elternseite) */
  sourcePageId: string;
  sourceTitle: string;
  inherited: boolean;
}

export interface SharingDto {
  pageId: string;
  scope: 'PRIVATE' | 'TEAM';
  /** Stufe des aktuellen Nutzers */
  myLevel: PermissionLevel;
  canManage: boolean;
  /** Stufe für alle Mitglieder (Team-Seiten) */
  general: PermissionLevel;
  entries: PermissionEntryDto[];
  /** Effektive Stufe je Mitglied */
  members: {
    userId: string;
    name: string;
    email: string;
    level: PermissionLevel;
    /** Stufe lässt sich nicht ändern (Workspace-Owner auf Team-Seiten, Owner privater Seiten) */
    fixed: boolean;
  }[];
  /** 1.3.8: Freigabelinks der Seite (nur für Personen mit vollen Rechten) */
  links: ShareLinkDto[];
}

// ---------------------------------------------------------------- 1.3.8: Freigabelinks

/** Stufen, die ein Freigabelink vergeben kann (nie "voll") */
export const SHARE_LINK_LEVELS = ['full', 'edit', 'interact', 'comment', 'view'] as const;
export type ShareLinkLevel = (typeof SHARE_LINK_LEVELS)[number];

export interface ShareLinkGuestDto {
  userId: string;
  name: string;
  joinedAt: string;
  lastSeenAt: string;
}

export interface ShareLinkDto {
  id: string;
  pageId: string;
  url: string;
  level: ShareLinkLevel;
  label: string | null;
  /** null = unbegrenzt gültig */
  expiresAt: string | null;
  expired: boolean;
  createdAt: string;
  /** Gäste, die den Link geöffnet haben */
  guests: ShareLinkGuestDto[];
}

const expiresAt = z.iso
  .datetime({ offset: true })
  .refine((v) => new Date(v).getTime() > Date.now(), 'Ablauf muss in der Zukunft liegen')
  .nullable();

export const createShareLinkSchema = z
  .object({
    level: z.enum(SHARE_LINK_LEVELS).default('view'),
    label: z.string().trim().max(100).nullish(),
    expiresAt: expiresAt.optional(),
  })
  .strict();

export const updateShareLinkSchema = z
  .object({
    level: z.enum(SHARE_LINK_LEVELS).optional(),
    label: z.string().trim().max(100).nullish(),
    expiresAt: expiresAt.optional(),
  })
  .strict();

/** Vorschau eines Freigabelinks vor dem Öffnen (ohne Inhalte) */
export interface ShareLinkInfoDto {
  status: 'ok' | 'expired';
  level: ShareLinkLevel;
  page: { id: string; workspaceId: string; title: string; icon: PageIcon | null };
  workspaceName: string;
  /** Kommentieren und bearbeiten verlangen einen Namen (sichtbar für andere) */
  requiresName: boolean;
  /** Angemeldet mit einem Konto, das die Seite ohnehin sieht: direkt dorthin */
  memberAccess: boolean;
  /** Angemeldet mit einem Konto ohne Zugriff (Gastzugang erst nach dem Abmelden) */
  signedInWithoutAccess: boolean;
  /** Dieser Browser ist bereits Gast über diesen Link */
  joined: boolean;
  /** Name des Gasts in diesem Browser (falls schon vorhanden) */
  guestName: string | null;
}

export const joinShareLinkSchema = z
  .object({ name: z.string().trim().min(1).max(60).optional() })
  .strict();

export interface JoinShareLinkResultDto {
  workspaceId: string;
  pageId: string;
}

/** Geteilte Einstiegsseiten eines Gasts in einem Workspace (Seitenleiste der Gastansicht) */
export interface GuestRootDto {
  pageId: string;
  title: string;
  icon: PageIcon | null;
  kind: 'PAGE' | 'DATABASE';
  level: ShareLinkLevel;
}

export const updateGuestSchema = z.object({ name: z.string().trim().min(1).max(60) }).strict();

/** Phase 10: Synced Block (Inhalt in eigener Seite unter der Ursprungsseite) */
export interface SyncedBlockInfoDto {
  pageId: string;
  originId: string;
  originTitle: string;
  canEdit: boolean;
}

/** Phase 10: Seite samt Unterseiten in einen anderen Workspace verschieben */
export const moveToWorkspaceSchema = z
  .object({
    workspaceId: z.uuid(),
    scope: z.enum(['PRIVATE', 'TEAM']).default('PRIVATE'),
  })
  .strict();

// ---------------------------------------------------------------- Phase 12: API-Tokens

export const API_TOKEN_SCOPES = ['read', 'write'] as const;

export const createApiTokenSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    scope: z.enum(API_TOKEN_SCOPES).default('read'),
    /** Gültigkeit in Tagen; ohne Angabe unbegrenzt */
    expiresInDays: z.number().int().min(1).max(3650).optional(),
  })
  .strict();

export interface ApiTokenDto {
  id: string;
  name: string;
  prefix: string;
  scope: 'read' | 'write';
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  /** Host des Programms, das sich über OAuth angemeldet hat; null bei selbst angelegten Tokens */
  app: string | null;
}

/** Nur direkt nach dem Anlegen: das vollständige Token */
export interface CreatedApiTokenDto extends ApiTokenDto {
  token: string;
}

// ---------------------------------------------------------------- Phase 12: Admin-Bereich

export interface AdminBackupDto {
  name: string;
  size: number;
  createdAt: string;
  trigger: string;
}

export interface AdminStatusDto {
  version: string;
  /** Installationsart (Docker Compose oder Home-Assistant-App), für passende Hinweise */
  deployment: 'docker' | 'homeassistant';
  /** Phase 12.2: neuestes Release (null = Prüfung aus oder nicht erreichbar) */
  update: { latest: string; url: string; available: boolean } | null;
  /** Update-Prüfung ist an (JOTION_UPDATE_CHECK), nur dann geht "Nach Updates suchen" */
  updateCheck: boolean;
  uptimeSeconds: number;
  checks: Record<string, { status: 'ok' | 'error'; message?: string }>;
  counts: { users: number; workspaces: number; pages: number; databases: number; files: number };
  storage: { filesBytes: number; databaseBytes: number };
  backups: {
    available: boolean;
    last: { at: string; ok: boolean; file?: string; error?: string } | null;
    requested: boolean;
    list: AdminBackupDto[];
  };
  /** 1.3.13: Update aus dem Admin-Bereich über den Update-Dienst (nur Docker Compose) */
  updater: AdminUpdaterDto;
}

/** 1.3.13: Zustand des Update-Dienstes und des letzten Updates aus dem Admin-Bereich */
export interface AdminUpdaterDto {
  /** Update-Dienst läuft und kann aktualisieren */
  available: boolean;
  /**
   * Grund, wenn nicht verfügbar: missing (Dienst fehlt oder antwortet nicht), disabled
   * (JOTION_WEB_UPDATE=false), source (eigener Build statt fertiger Images), docker (kein
   * Zugriff auf Docker oder den Projektordner), homeassistant (Home Assistant aktualisiert)
   */
  reason: 'missing' | 'disabled' | 'source' | 'docker' | 'homeassistant' | null;
  /** Anforderung liegt vor, der Dienst hat sie noch nicht übernommen */
  requested: boolean;
  /** Letztes Update aus dem Admin-Bereich (null = noch keins) */
  job: {
    state: 'running' | 'ok' | 'failed';
    target: string;
    startedAt: string;
    finishedAt: string | null;
    error: string | null;
  } | null;
  /** Letzte Zeilen des Protokolls */
  log: string[];
}

/** 1.3.13: Update starten; ohne Version die neueste laut Update-Prüfung */
export const startAdminUpdateSchema = z
  .object({
    version: z
      .string()
      .regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/)
      .optional(),
  })
  .strict();

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  disabled: boolean;
  /** 1.2: registriert, aber noch nicht freigeschaltet */
  pending: boolean;
  createdAt: string;
  lastSeenAt: string | null;
  workspaces: number;
}

export interface AdminSettingsDto {
  registration: 'closed' | 'approval';
}

export const updateAdminSettingsSchema = z
  .object({ registration: z.enum(['closed', 'approval']) })
  .strict();

/** 1.3.6: Einladungslink für den Server (eigenes Konto, ohne Beitritt zu einem Workspace) */
export interface ServerInviteDto {
  id: string;
  note: string | null;
  expiresAt: string;
  maxUses: number;
  uses: number;
  createdAt: string;
  /** nur direkt nach dem Erstellen enthalten */
  url?: string;
}
export const createServerInviteSchema = z
  .object({
    note: z.string().trim().max(200).optional(),
    expiresInDays: z.number().int().min(1).max(30).default(7),
    maxUses: z.number().int().min(1).max(50).default(1),
  })
  .strict();

export const updateAdminUserSchema = z
  .object({ isAdmin: z.boolean().optional(), disabled: z.boolean().optional() })
  .strict();

/** 1.3.9: To-do in einer Seite abhaken (ab Stufe "interagieren", Editor bleibt schreibgeschützt). */
export const setTaskCheckedSchema = z.object({ checked: z.boolean() }).strict();
export type SetTaskCheckedInput = z.infer<typeof setTaskCheckedSchema>;

/** Eigenschaftstypen, deren Werte ab "interagieren" geändert werden dürfen (nur vorhandene Optionen). */
export const INTERACT_PROPERTY_TYPES = ['checkbox', 'status', 'select', 'multi_select'] as const;
export const canInteractWith = (type: string) =>
  (INTERACT_PROPERTY_TYPES as readonly string[]).includes(type);

/** 1.3.9: Button-Block drücken; mit Seite reicht "interagieren" auf ihr (auch für Gäste). */
export const runButtonSchema = z.object({ pageId: z.uuid().optional() }).strict();
