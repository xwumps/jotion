import type { Editor } from '@tiptap/react';

/**
 * Offene Editoren je Seite, damit das Seitenmenü "Rückgängig" und "Wiederherstellen" auslösen kann
 * (der Editor lebt in der Seite, das Menü in der Kopfzeile).
 */
const editors = new Map<string, Editor>();

export function registerEditor(pageId: string, editor: Editor): () => void {
  editors.set(pageId, editor);
  return () => {
    if (editors.get(pageId) === editor) editors.delete(pageId);
  };
}

function editable(pageId: string): Editor | null {
  const editor = editors.get(pageId);
  return editor && !editor.isDestroyed && editor.isEditable ? editor : null;
}

// Ohne Fokus: Menü bzw. Blatt bleiben offen, auf dem Handy springt keine Tastatur auf
export function undoInPage(pageId: string): boolean {
  const editor = editable(pageId);
  return !!editor && editor.commands.undo();
}

export function redoInPage(pageId: string): boolean {
  const editor = editable(pageId);
  return !!editor && editor.commands.redo();
}

/** Gibt es etwas zum Rückgängigmachen bzw. Wiederherstellen? */
export function historyState(pageId: string): { undo: boolean; redo: boolean } {
  const editor = editable(pageId);
  if (!editor) return { undo: false, redo: false };
  return { undo: editor.can().undo(), redo: editor.can().redo() };
}
