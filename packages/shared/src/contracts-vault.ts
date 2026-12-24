import type { PageIcon } from './contracts';

/** Jotion wie ein Obsidian-Vault: Verweise, Graph, Tagesnotizen, Tags. */

// ---------- Verweise ----------
/** Textausschnitt mit hervorgehobenen Stellen [Start, Ende) */
export interface SnippetDto {
  blockId: string;
  text: string;
  highlights: [number, number][];
}

/** Fundstellen je verweisender Seite (Seiten ohne Text um den Verweis fehlen) */
export type BacklinkContextDto = Record<string, SnippetDto[]>;

/** Seite, in deren Text der Titel einer anderen steht, ohne sie zu verlinken */
export interface UnlinkedMentionDto extends SnippetDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  path: string;
}
