/**
 * API-Verträge zwischen web und api (Zod-Schemas + abgeleitete Typen).
 * Eingaben werden in der API mit diesen Schemas validiert, die Oberfläche nutzt dieselben Typen.
 */
import { z } from 'zod';

export const uuid = z.uuid();

// ---------- Fehler ----------
export const ERROR_CODES = [
  'bad_request',
  'validation_failed',
  'unauthenticated',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'setup_required',
  'already_set_up',
  'invalid_credentials',
  'token_invalid',
  'pending_approval',
  'cycle',
  'payload_too_large',
  'unsupported_media_type',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export interface ApiError {
  error: { code: ErrorCode; message: string; details?: unknown };
}

// ---------- Auth ----------
export const PASSWORD_MIN_LENGTH = 10;
// Erst normalisieren (Leerzeichen, Großschreibung), dann Format prüfen
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Ungültige E-Mail-Adresse'));
const password = z.string().min(PASSWORD_MIN_LENGTH).max(256);
const displayName = z.string().trim().min(1).max(100);

export const setupSchema = z.object({
  name: displayName,
  email,
  password,
  workspaceName: z.string().trim().min(1).max(100),
});
export type SetupInput = z.input<typeof setupSchema>;

export const loginSchema = z.object({ email, password: z.string().min(1).max(256) });
export type LoginInput = z.input<typeof loginSchema>;

export const registerWithInviteSchema = z.object({
  token: z.string().min(20).max(200),
  name: displayName,
  email,
  password,
});
export type RegisterWithInviteInput = z.input<typeof registerWithInviteSchema>;

/** 1.2: freie Registrierung (Konto wartet danach auf Freischaltung durch einen Admin) */
export const signupSchema = z.object({
  name: displayName,
  email,
  password,
  /** 1.3.6: Server-Einladungslink eines Admins: sofort freigeschaltet, auch bei geschlossener Registrierung */
  code: z.string().min(20).max(200).optional(),
});
export type SignupInput = z.input<typeof signupSchema>;

export const REGISTRATION_MODES = ['closed', 'approval'] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];

/** 1.3.6: eigenes Konto löschen, bestätigt mit Namen und Passwort */
export const deleteAccountSchema = z
  .object({ confirmName: z.string().max(200), password: z.string().min(1).max(256) })
  .strict();

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: password,
});
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  newPassword: password,
});
export const updateProfileSchema = z.object({
  name: displayName.optional(),
  locale: z.enum(['de', 'en']).nullable().optional(),
});

export interface UserDto {
  id: string;
  email: string;
  name: string;
  locale: string | null;
  /** Phase 12: Instanz-Admin (Admin-Bereich) */
  isAdmin?: boolean;
  /** 1.3.8: Gast über einen Freigabelink (kein Konto) */
  isGuest?: boolean;
}

export interface WorkspaceSummaryDto {
  id: string;
  name: string;
  icon: PageIcon | null;
  /** 1.3.8: GUEST = Gast über einen Freigabelink */
  role: WorkspaceRole | 'GUEST';
}

export interface MeDto {
  user: UserDto;
  workspaces: WorkspaceSummaryDto[];
  /** 1.2: nur für Instanz-Admins: Konten, die auf Freischaltung warten */
  pendingApprovals?: number;
  /** 1.2: nur für Instanz-Admins: offenes Feedback */
  openFeedback?: number;
}

export interface SetupStatusDto {
  setupRequired: boolean;
  /** 1.2: ob sich neue Personen selbst registrieren können */
  registration: RegistrationMode;
}

// ---------- Workspaces ----------
export const WORKSPACE_ROLES = ['OWNER', 'MEMBER'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/** Farben für Icons (wie die Optionsfarben in Datenbanken) */
export const PAGE_ICON_COLORS = [
  'default',
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const;
export type PageIconColor = (typeof PAGE_ICON_COLORS)[number];

export const pageIconSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('emoji'), value: z.string().min(1).max(16) }),
  z.object({ type: z.literal('file'), fileId: uuid }),
  /** Material Design Icon: Name, SVG-Pfad (24er Raster) und Farbe */
  z.object({
    type: z.literal('icon'),
    name: z
      .string()
      .max(80)
      .regex(/^[a-z0-9-]+$/),
    path: z
      .string()
      .min(1)
      .max(8000)
      .regex(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/),
    color: z.enum(PAGE_ICON_COLORS).default('default'),
  }),
]);
export type PageIcon = z.infer<typeof pageIconSchema>;

export const COVER_GRADIENTS = [
  'sunrise',
  'ocean',
  'forest',
  'dusk',
  'sand',
  'slate',
  // 1.3.6: weitere Verläufe
  'aurora',
  'peach',
  'mint',
  'lavender',
  'sunset',
  'midnight',
  'berry',
  'lime',
  'sky',
  'coral',
  'ember',
  'glacier',
] as const;
/** 1.3.6: einfarbige Cover */
export const COVER_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'brown',
  'gray',
  'cream',
  'black',
] as const;
/** 1.3.6: Muster (reines CSS, keine Bilddateien) */
export const COVER_PATTERNS = [
  'dots',
  'grid',
  'stripes',
  'waves',
  'checks',
  'confetti',
  'blueprint',
  'linen',
  'zigzag',
] as const;
/** Herkunft eines Stockbilds (Openverse), wird am Cover angezeigt */
export const coverCreditSchema = z.object({
  title: z.string().max(300).optional(),
  author: z.string().max(200).optional(),
  license: z.string().max(40).optional(),
  url: z
    .string()
    .url()
    .max(1000)
    .refine((u) => u.startsWith('https://'), 'Nur https'),
});
export type CoverCredit = z.infer<typeof coverCreditSchema>;

/** 1.3.6: Treffer der Stockbild-Suche (Openverse) */
export interface StockImageDto {
  id: string;
  thumb: string;
  width: number | null;
  height: number | null;
  credit: CoverCredit;
}
export interface StockSearchDto {
  results: StockImageDto[];
  hasMore: boolean;
}
export const stockSearchSchema = z.object({
  q: z.string().trim().min(1).max(100),
  page: z.coerce.number().int().min(1).max(20).default(1),
});
export const stockImportSchema = z.object({ id: uuid }).strict();
export const pageCoverSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('gradient'), value: z.enum(COVER_GRADIENTS) }),
  z.object({ type: z.literal('color'), value: z.enum(COVER_COLORS) }),
  z.object({ type: z.literal('pattern'), value: z.enum(COVER_PATTERNS) }),
  z.object({
    type: z.literal('file'),
    fileId: uuid,
    positionY: z.number().min(0).max(100).default(50),
    credit: coverCreditSchema.optional(),
  }),
]);
export type PageCover = z.infer<typeof pageCoverSchema>;

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  icon: pageIconSchema.nullable().optional(),
});
export const updateWorkspaceSchema = createWorkspaceSchema.partial();

/** 1.2: Löschen eines Workspace bestätigt man durch Eingabe seines Namens */
export const deleteWorkspaceSchema = z.object({ confirmName: z.string().max(200) }).strict();

/** 1.2: Tage, die ein gelöschter Workspace wiederherstellbar bleibt */
export const WORKSPACE_TRASH_DAYS = 30;

export interface DeletedWorkspaceDto {
  id: string;
  name: string;
  icon: PageIcon | null;
  deletedAt: string;
  /** Zeitpunkt, ab dem der Workspace endgültig gelöscht wird */
  purgeAt: string;
}

export const createInvitationSchema = z.object({
  role: z.enum(WORKSPACE_ROLES).default('MEMBER'),
  note: z.string().trim().max(200).optional(),
  expiresInDays: z.number().int().min(1).max(30).default(7),
  maxUses: z.number().int().min(1).max(50).default(1),
});

export const updateMemberSchema = z.object({ role: z.enum(WORKSPACE_ROLES) });

export interface MemberDto {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
  /** 1.3.9: Gast über einen Freigabelink (nur mit ?guests=1, für Personen-Spalten) */
  guest?: boolean;
}

export interface InvitationDto {
  id: string;
  role: WorkspaceRole;
  note: string | null;
  expiresAt: string;
  maxUses: number;
  uses: number;
  createdAt: string;
  /** nur direkt nach dem Erstellen enthalten */
  url?: string;
}

export interface InvitationPreviewDto {
  workspaceName: string;
  role: WorkspaceRole;
}

export interface ResetLinkDto {
  url: string;
  expiresAt: string;
}

// ---------- Pages ----------
export const PAGE_SCOPES = ['PRIVATE', 'TEAM'] as const;
export type PageScope = (typeof PAGE_SCOPES)[number];
export const PAGE_TITLE_MAX = 2000;

export const pageSettingsSchema = z
  .object({
    font: z.enum(['default', 'serif', 'mono']).optional(),
    smallText: z.boolean().optional(),
    fullWidth: z.boolean().optional(),
    locked: z.boolean().optional(),
    /** Rückverweise unter dem Titel ausblenden */
    hideBacklinks: z.boolean().optional(),
    /** Karteikarten: Seite ist ein Stapel */
    deck: z.boolean().optional(),
  })
  .strict();
export type PageSettings = z.infer<typeof pageSettingsSchema> & {
  /** Seite "KI-Gedächtnis" ihres Besitzers (setzt nur der Server) */
  aiMemory?: boolean;
  /** Whiteboard statt Text (steht ab dem Anlegen fest, setzt nur der Server) */
  board?: boolean;
  /** Rückblick: "root" für die Sammelseite, sonst der Zeitraum, z. B. "2026-W52" (nur Server) */
  review?: string;
};

/** Platzierung: unter parentId, zwischen afterId und beforeId (beide optional). */
const placement = {
  parentId: uuid.nullable().optional(),
  scope: z.enum(PAGE_SCOPES).optional(),
  afterId: uuid.nullable().optional(),
  beforeId: uuid.nullable().optional(),
};

export const createPageSchema = z.object({
  ...placement,
  title: z.string().max(PAGE_TITLE_MAX).optional(),
  icon: pageIconSchema.nullable().optional(),
  /** false, wenn der Editor den Unterseiten-Block selbst an der Cursorposition einfügt */
  insertBlock: z.boolean().default(true),
});
export type CreatePageInput = z.input<typeof createPageSchema>;

export const updatePageSchema = z.object({
  title: z.string().max(PAGE_TITLE_MAX).optional(),
  icon: pageIconSchema.nullable().optional(),
  cover: pageCoverSchema.nullable().optional(),
  settings: pageSettingsSchema.optional(),
});
export type UpdatePageInput = z.input<typeof updatePageSchema>;

export const movePageSchema = z.object(placement);
export type MovePageInput = z.input<typeof movePageSchema>;

export interface PageTreeNodeDto {
  id: string;
  parentId: string | null;
  position: string;
  title: string;
  icon: PageIcon | null;
  scope: PageScope;
  hasChildren: boolean;
  /** Zuletzt bearbeitet (zum Sortieren der Abschnitte in der Seitenleiste) */
  lastEditedAt?: string;
}

export interface BreadcrumbDto {
  id: string;
  title: string;
  icon: PageIcon | null;
}

export interface PageDto extends PageTreeNodeDto {
  workspaceId: string;
  cover: PageCover | null;
  settings: PageSettings;
  ownerId: string;
  createdBy: { id: string; name: string };
  lastEditedBy: { id: string; name: string };
  createdAt: string;
  lastEditedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
  isFavorite: boolean;
  breadcrumbs: BreadcrumbDto[];
  /** Rechte des aktuellen Nutzers auf dieser Seite */
  canEdit: boolean;
  /** Phase 10: Zugriffsstufe des aktuellen Nutzers */
  level: 'full' | 'edit' | 'interact' | 'comment' | 'view' | 'none';
  /** 1.3.9: Außer mir darf noch jemand mindestens interagieren (To-dos zeigen dann, wer abgehakt hat) */
  sharedForInteraction: boolean;
  /** Phase 4: Seite, Datenbank oder Datenbankzeile (databaseId bei Zeilen) */
  kind: 'PAGE' | 'DATABASE' | 'DATABASE_ROW' | 'ROW_TEMPLATE' | 'SYNCED_BLOCK';
  /** Phase 9: eigene Vorlage (Galerie) */
  isTemplate: boolean;
  databaseId: string | null;
  /** Nur bei eigenen Tagesnotizen: Tag und die Notizen davor und danach */
  journal: JournalNavDto | null;
}

export interface JournalNavDto {
  /** YYYY-MM-DD */
  date: string;
  prev: { date: string; pageId: string } | null;
  next: { date: string; pageId: string } | null;
}

/** Kompakte Seiteninfo für Verweise im Editor (ohne Besuch zu zählen). */
export interface PageSummaryDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  archived: boolean;
  deleted: boolean;
}

export interface SearchResultDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  /** Titel der Vorfahren, z. B. "Projekt / Planung" */
  path: string;
  lastEditedAt: string;
}

export interface TrashItemDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  deletedAt: string;
  deletedBy: string | null;
  /** Titel der Elternseite, falls vorhanden */
  parentTitle: string | null;
  canDeletePermanently: boolean;
}

/** Seite, die per Erwähnung oder Seitenlink auf eine andere verweist (Rückverweis). */
export interface BacklinkDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  /** Titel der Vorfahren, z. B. "Projekt / Planung" */
  path: string;
}

export interface RecentPageDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  visitedAt: string;
}

export interface FavoriteDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  position: string;
  hasChildren: boolean;
  lastEditedAt?: string;
}

export const reorderFavoriteSchema = z.object({
  afterId: uuid.nullable().optional(),
  beforeId: uuid.nullable().optional(),
});

// ---------- Dateien ----------
export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
export interface FileDto {
  id: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  url: string;
}

// ---------- Realtime ----------
export const REALTIME_EVENT_TYPES = [
  'page.created',
  'page.updated',
  'page.moved',
  'page.trashed',
  'page.restored',
  'page.deleted',
  'page.archived',
  /** Phase 10: Freigaben geändert (ohne Inhalt, geht an alle Mitglieder) */
  'page.access.changed',
  /** Phase 10: neue Benachrichtigung (nur an den Empfänger) */
  'notification.created',
  /** Phase 10: Kommentare einer Seite geändert */
  'comments.changed',
  'workspace.updated',
  'members.changed',
  'database.changed',
  'database.rows.changed',
  /** Kochbuch: Rezepte, Essensplan oder Einkaufsliste (payload.part), ohne Inhalt */
  'recipes.changed',
  /** Familienplaner, ohne Inhalt */
  'family.changed',
] as const;
export type RealtimeEventType = (typeof REALTIME_EVENT_TYPES)[number];
export interface RealtimeEvent {
  id: string;
  type: RealtimeEventType;
  entityId: string;
  payload: Record<string, unknown>;
  actorId: string | null;
}

// ---------------------------------------------------------------- 1.2: Feedback

export const FEEDBACK_KINDS = ['SUGGESTION', 'PROBLEM'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const createFeedbackSchema = z
  .object({
    kind: z.enum(FEEDBACK_KINDS),
    text: z.string().trim().min(3).max(4000),
    /** Pfad der aktuellen Seite (ohne Host und Query) */
    path: z
      .string()
      .max(300)
      .regex(/^\/[\w\-./]*$/)
      .optional(),
  })
  .strict();

export const updateFeedbackSchema = z.object({ done: z.boolean() }).strict();

export interface FeedbackDto {
  id: string;
  kind: FeedbackKind;
  text: string;
  path: string | null;
  appVersion: string;
  browser: string | null;
  /** Absender (nur im Admin-Bereich sichtbar, nie im GitHub-Issue) */
  user: { name: string; email: string } | null;
  createdAt: string;
  doneAt: string | null;
  /** Vorausgefülltes GitHub-Issue ohne Name und E-Mail */
  issueUrl: string;
}
