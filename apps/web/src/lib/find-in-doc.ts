import type { Node as PMNode } from '@tiptap/pm/model';

export interface Match {
  from: number;
  to: number;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Alle Fundstellen im Dokument, je Textblock (über fett, Links usw. hinweg) */
export function findMatches(doc: PMNode, query: string, matchCase: boolean): Match[] {
  if (!query) return [];
  const re = new RegExp(escape(query), matchCase ? 'gu' : 'giu');
  const out: Match[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Eingebettete Elemente zählen als ein Zeichen, so passt die Textstelle zur Position
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    for (const m of text.matchAll(re))
      out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length });
    return false;
  });
  return out;
}
