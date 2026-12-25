import { z } from 'zod';
import { PAGE_TITLE_MAX, type PageIcon } from './contracts';

/** Whiteboards: Seiten mit settings.board, Elemente im Yjs-Dokument (siehe @jotion/editor/board). */

/** Neues Whiteboard, auf Wunsch mit den Elementen einer Vorlage */
export const createBoardSchema = z
  .object({
    title: z.string().max(PAGE_TITLE_MAX).default(''),
    parentId: z.string().uuid().nullable().optional(),
    elements: z.array(z.record(z.string(), z.unknown())).max(500).default([]),
  })
  .strict();
export type CreateBoardInput = z.input<typeof createBoardSchema>;

export interface BoardSummaryDto {
  pageId: string;
  title: string;
  icon: PageIcon | null;
  private: boolean;
  lastEditedAt: string;
  lastEditedBy: string;
  /** Zahl aller Elemente */
  count: number;
  /** Elemente für die Vorschau (BoardElement aus @jotion/editor/board), Striche vereinfacht */
  preview: unknown[];
}
