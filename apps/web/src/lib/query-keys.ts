export const qk = {
  me: ['me'] as const,
  deletedWorkspaces: ['deleted-workspaces'] as const,
  sidebar: (ws: string) => ['sidebar', ws] as const,
  children: (pageId: string) => ['children', pageId] as const,
  page: (pageId: string) => ['page', pageId] as const,
  favorites: (ws: string) => ['favorites', ws] as const,
  recent: (ws: string) => ['recent', ws] as const,
  trash: (ws: string) => ['trash', ws] as const,
  archive: (ws: string) => ['archive', ws] as const,
  members: (ws: string) => ['members', ws] as const,
  /** Mitglieder und sichtbare Gäste (Personen-Spalten); wird mit members ungültig */
  people: (ws: string) => ['members', ws, 'people'] as const,
  invitations: (ws: string) => ['invitations', ws] as const,
  inbox: (ws: string) => ['inbox', ws] as const,
  apiTokens: ['apiTokens'] as const,
  focusDays: ['focus-days'] as const,
  insights: ['insights'] as const,
  aiMemory: (ws: string) => ['ai-memory', ws] as const,
  boards: (ws: string) => ['boards', ws] as const,
  cards: (ws: string) => ['cards', ws] as const,
  /** Alles aus der Bibliothek liegt darunter (Liste, Einträge, Markierungen, Zählung) */
  library: (ws: string) => ['library', ws] as const,
  /** Kochbuch: darunter recipes (Liste, einzelne), meals (Essensplan), shopping, summary */
  recipes: (ws: string) => ['recipes', ws] as const,
  studyPlan: (ws: string) => ['studyPlan', ws] as const,
  comments: (pageId: string) => ['comments', pageId] as const,
};
