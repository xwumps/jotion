import type { Editor } from '@tiptap/react';

/**
 * Offene Editoren je Seite, damit das Seitenmenü "Rückgängig" auslösen kann
 * (der Editor lebt in der Seite, das Menü in der Kopfzeile).
 */
const editors = new Map<string, Editor>();

export function registerEditor(pageId: string, editor: Editor): () => void {
  editors.set(pageId, editor);
  return () => {
    if (editors.get(pageId) === editor) editors.delete(pageId);
  };
}

export function undoInPage(pageId: string): boolean {
  const editor = editors.get(pageId);
  if (!editor || editor.isDestroyed || !editor.isEditable) return false;
  return editor.chain().focus().undo().run();
}
