import type { Editor, JSONContent } from '@tiptap/react';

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

/** Blöcke ganz oben in die offene Seite setzen; false, wenn sie nicht bearbeitbar offen ist */
export function insertAtTop(pageId: string, content: JSONContent[]): boolean {
  const editor = editable(pageId);
  return !!editor && editor.commands.insertContentAt(0, content);
}

/** Gibt es etwas zum Rückgängigmachen bzw. Wiederherstellen? */
export function historyState(pageId: string): { undo: boolean; redo: boolean } {
  const editor = editable(pageId);
  if (!editor) return { undo: false, redo: false };
  return { undo: editor.can().undo(), redo: editor.can().redo() };
}

/** Wörter im Seiteninhalt wie die Wortzahl im Notion-Seitenmenü, null ohne offenen Editor */
export function wordCount(pageId: string): number | null {
  const editor = editors.get(pageId);
  if (!editor || editor.isDestroyed) return null;
  const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, ' ', ' ');
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
