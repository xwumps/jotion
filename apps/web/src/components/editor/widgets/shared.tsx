'use client';

import { CONTENT_COLOR_NAMES, type ContentColorName } from '@jotion/editor';
import { cn } from '@jotion/ui';
import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type CSSProperties } from 'react';

/** Farbe eines Blocks als Variable --w; ohne eigene Farbe gilt die Akzentfarbe */
export const widgetColor = (color: ContentColorName) =>
  ({ '--w': color === 'default' ? 'var(--accent)' : `var(--c-${color})` }) as CSSProperties;

/**
 * Bedienelemente im Block (Attribut data-widget-ui) gehören der Ansicht, nicht ProseMirror.
 * Ziehen und Ablegen bleibt beim Editor.
 */
export const stopWidgetEvents = ({ event }: { event: Event }) =>
  !event.type.startsWith('drag') &&
  event.type !== 'drop' &&
  Boolean((event.target as HTMLElement | null)?.closest?.('[data-widget-ui]'));

export const useEditable = (editor: Editor) =>
  useEditorState({ editor, selector: ({ editor: e }) => e.isEditable });

/** Titelzeile eines Blocks: Eingabefeld beim Bearbeiten, sonst Text */
export function TitleInput({
  value,
  editable,
  placeholder,
  onChange,
  className,
  testId,
}: {
  value: string;
  editable: boolean;
  placeholder: string;
  onChange: (v: string) => void;
  className?: string;
  testId: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  if (!editable)
    return value ? (
      <div className={cn('break-words', className)} data-testid={testId}>
        {value}
      </div>
    ) : null;
  return (
    <input
      value={draft}
      maxLength={200}
      placeholder={placeholder}
      aria-label={placeholder}
      // Sofort speichern, der Block kann durch eine Änderung anderer neu aufgebaut werden
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(e.target.value);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onPaste={(e) => e.stopPropagation()}
      className={cn(
        'w-full min-w-0 bg-transparent outline-none placeholder:text-fg-subtle',
        className,
      )}
      data-widget-ui
      data-testid={testId}
    />
  );
}

export function Swatches({
  value,
  onChange,
}: {
  value: ContentColorName;
  onChange: (c: ContentColorName) => void;
}) {
  const t = useTranslations('editor');
  return (
    <div
      className="grid grid-cols-10 gap-1 touch:grid-cols-5 touch:justify-items-center touch:gap-2"
      role="radiogroup"
      aria-label={t('color')}
    >
      {CONTENT_COLOR_NAMES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={c === value}
          aria-label={t(`colors.${c}`)}
          title={t(`colors.${c}`)}
          onClick={() => onChange(c)}
          style={widgetColor(c)}
          className={cn(
            'size-5 rounded-full bg-[var(--w)] ring-offset-2 ring-offset-[var(--bg-elevated)] transition-shadow touch:size-8',
            c === value && 'ring-2 ring-[var(--w)]',
          )}
          data-testid={`widget-color-${c}`}
        />
      ))}
    </div>
  );
}

/** Zwei oder mehr Möglichkeiten nebeneinander, eine ist gewählt */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
  testId: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex rounded-lg bg-hover p-0.5 text-[12px] font-medium"
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          onClick={() => onChange(v)}
          className={cn(
            'h-6 flex-1 whitespace-nowrap rounded-md px-2 transition-colors touch:h-9 touch:px-3',
            v === value ? 'bg-bg text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
          )}
          data-testid={`${testId}-${v}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
