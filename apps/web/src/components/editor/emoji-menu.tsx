'use client';

import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import Suggestion, { exitSuggestion, type SuggestionProps } from '@tiptap/suggestion';
import { cn } from '@jotion/ui';
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { loadIconData, searchEmojis, type EmojiData } from '../../lib/icon-data';
import { useHoverSelect } from '@/lib/use-hover-select';

/**
 * Emojis wie in Notion: ":" am Wortanfang und mindestens zwei Buchstaben ("rak") zeigen passende
 * Emojis, Enter fügt das gewählte ein. Uhrzeiten wie "10:30" lösen nichts aus.
 */
type EmojiItem = ReturnType<typeof searchEmojis>[number];

interface ListProps {
  items: EmojiItem[];
  label: string;
  onSelect: (item: EmojiItem) => void;
}
interface ListHandle {
  onKeyDown: (e: KeyboardEvent) => boolean;
}

const EmojiList = forwardRef<ListHandle, ListProps>(function EmojiList(
  { items, label, onSelect },
  ref,
) {
  const [index, setIndex] = useState(0);
  const hover = useHoverSelect(setIndex);
  useEffect(() => setIndex(0), [items]);
  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (!items.length) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight')
        return (setIndex((i) => (i + 1) % items.length), true);
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
        return (setIndex((i) => (i - 1 + items.length) % items.length), true);
      if (e.key === 'Enter' || e.key === 'Tab') {
        const item = items[index];
        if (item) onSelect(item);
        return true;
      }
      return false;
    },
  }));
  if (!items.length) return null;
  return (
    <div
      role="listbox"
      aria-label={label}
      data-testid="emoji-menu"
      className="w-[260px] rounded-[10px] bg-bg-elevated p-1 text-fg shadow-popover"
    >
      {items.map((item, i) => (
        <button
          key={item.emoji}
          type="button"
          role="option"
          aria-selected={i === index}
          data-testid="emoji-option"
          onMouseMove={hover(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(item);
          }}
          className={cn(
            'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px]',
            i === index && 'bg-hover',
          )}
        >
          <span className="text-[18px] leading-none">{item.emoji}</span>
          <span className="truncate text-fg-muted">{item.name}</span>
        </button>
      ))}
    </div>
  );
});

export const emojiPluginKey = new PluginKey('jotion-emoji');

export function createEmojiSuggestion(getLabel: () => string, getLocale: () => string) {
  return Extension.create({
    name: 'emojiSuggestion',
    addProseMirrorPlugins() {
      return [
        Suggestion<EmojiItem, EmojiItem>({
          editor: this.editor,
          pluginKey: emojiPluginKey,
          char: ':',
          allowSpaces: false,
          allow: ({ state, range }) =>
            state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
          items: async ({ query }) => {
            if (query.length < 2 || !/^[\p{L}\d_-]+$/u.test(query)) return [];
            try {
              const data = await loadIconData<EmojiData>('emoji.json');
              return searchEmojis(data, query, getLocale());
            } catch {
              return [];
            }
          },
          command: ({ editor, range, props }) => {
            editor.chain().focus().deleteRange(range).insertContent(props.emoji).run();
          },
          render: () => {
            let renderer: ReactRenderer<ListHandle, ListProps> | null = null;
            let host: HTMLDivElement | null = null;
            const place = (props: SuggestionProps<EmojiItem, EmojiItem>) => {
              const rect = props.clientRect?.();
              if (!rect || !host) return;
              const below = window.innerHeight - rect.bottom > 300;
              host.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 268))}px`;
              host.style.top = below
                ? `${rect.bottom + 6}px`
                : `${Math.max(8, rect.top - 6 - props.items.length * 32 - 8)}px`;
            };
            const update = (props: SuggestionProps<EmojiItem, EmojiItem>) => {
              renderer?.updateProps({
                items: props.items,
                label: getLabel(),
                onSelect: (item: EmojiItem) => props.command(item),
              });
              place(props);
            };
            return {
              onStart: (props) => {
                host = document.createElement('div');
                host.style.position = 'fixed';
                host.style.zIndex = '60';
                document.body.appendChild(host);
                renderer = new ReactRenderer(EmojiList, {
                  editor: props.editor,
                  props: {
                    items: props.items,
                    label: getLabel(),
                    onSelect: (item: EmojiItem) => props.command(item),
                  },
                });
                host.appendChild(renderer.element);
                place(props);
              },
              onUpdate: (props) => {
                if (props.loading) return;
                if (props.query.length > 30) {
                  exitSuggestion(props.editor.view, emojiPluginKey);
                  return;
                }
                update(props);
              },
              onKeyDown: ({ event }) => {
                if (event.key === 'Escape') return false;
                return renderer?.ref?.onKeyDown(event) ?? false;
              },
              onExit: () => {
                renderer?.destroy();
                host?.remove();
                renderer = null;
                host = null;
              },
            };
          },
        }),
      ];
    },
  });
}
