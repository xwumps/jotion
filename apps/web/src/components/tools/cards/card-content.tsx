'use client';

import { jotionExtensions } from '@jotion/editor';
import type { CardContent as Content } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { EditorContent, useEditor } from '@tiptap/react';
import { useMemo } from 'react';
import { EditorPageContext } from '../../editor/editor-context';
import { nodeViewOverrides } from '../../editor/node-views';

/** Eine Seite einer Karte, dargestellt wie auf der Seite selbst (Bilder, Formeln, Listen) */
export function CardContent({
  ws,
  pageId,
  content,
  className,
  testId,
}: {
  ws: string;
  pageId: string;
  content: Content;
  className?: string;
  testId: string;
}) {
  const extensions = useMemo(() => jotionExtensions({ overrides: nodeViewOverrides }), []);
  const editor = useEditor(
    {
      extensions,
      editable: false,
      immediatelyRender: false,
      content: { type: 'doc', content },
      editorProps: { attributes: { class: 'jt-editor', 'data-testid': testId } },
    },
    [content],
  );
  // Kurze Antworten stehen mittig, Listen und längere Texte links
  const short = content.length === 1 && content[0]!.type === 'paragraph';
  return (
    <EditorPageContext.Provider value={{ workspaceId: ws, pageId }}>
      <EditorContent
        editor={editor}
        className={cn(
          '[&_.jt-editor]:min-h-0! [&_.jt-editor]:pb-0!',
          short && 'text-center',
          className,
        )}
      />
    </EditorPageContext.Provider>
  );
}
