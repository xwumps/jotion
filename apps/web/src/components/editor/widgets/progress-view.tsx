'use client';

import { contentColor, countTasks, percent, Progress, taskPercent } from '@jotion/editor';
import { cn } from '@jotion/ui';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditorState,
  type NodeViewProps,
} from '@tiptap/react';
import { Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import {
  Segmented,
  stopWidgetEvents,
  Swatches,
  TitleInput,
  useEditable,
  widgetColor,
} from './shared';

const RADIUS = 30;
const LENGTH = 2 * Math.PI * RADIUS;

function ProgressView({ node, updateAttributes, editor, selected }: NodeViewProps) {
  const t = useTranslations('widgets.progress');
  const editable = useEditable(editor);
  const auto = node.attrs.mode === 'tasks';
  const ring = node.attrs.shape === 'ring';
  const color = contentColor(node.attrs.color);
  const tasks = useEditorState({
    editor,
    selector: ({ editor: e }) => (auto ? countTasks(e.state.doc) : null),
  });
  // Beim Ziehen erst am Ende speichern, sonst entsteht je Pixel eine Änderung
  const [draft, setDraft] = useState<number | null>(null);
  const saved = percent(node.attrs.value);
  useEffect(() => setDraft(null), [saved]);
  const value = tasks ? taskPercent(tasks) : (draft ?? saved);
  const save = (v: number) => {
    if (v === saved) setDraft(null);
    else updateAttributes({ value: percent(v) });
  };
  const manual = editable && !auto;
  const meter = {
    role: 'progressbar',
    'aria-valuenow': value,
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-label': String(node.attrs.title || t('label')),
  };
  const number = (
    <span className="tabular-nums" data-testid="progress-value">
      {value} %
    </span>
  );

  return (
    <NodeViewWrapper
      className={cn('jt-widget group/widget', selected && 'is-selected')}
      data-type="progress"
      data-id={node.attrs.id}
      data-done={value === 100 || undefined}
      style={widgetColor(color)}
      contentEditable={false}
      data-testid="progress"
    >
      {ring && (
        <div className="relative size-[76px] shrink-0" {...meter}>
          <svg viewBox="0 0 76 76" className="size-full -rotate-90">
            <circle cx="38" cy="38" r={RADIUS} className="jt-ring-track" />
            <circle
              cx="38"
              cy="38"
              r={RADIUS}
              className="jt-ring-value"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - value / 100)}
              opacity={value ? 1 : 0}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[15px] font-semibold">
            {number}
          </span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <TitleInput
            value={String(node.attrs.title ?? '')}
            editable={editable}
            placeholder={t('title')}
            onChange={(title) => updateAttributes({ title })}
            className="flex-1 text-[15px] font-semibold leading-6"
            testId="progress-title"
          />
          {!ring && <span className="ml-auto shrink-0 text-[15px] font-semibold">{number}</span>}
        </div>
        {!ring && (
          <div className="jt-bar" {...(manual ? {} : meter)}>
            <div className="jt-bar-value" style={{ width: `${value}%` }} />
            {manual && (
              <input
                type="range"
                min={0}
                max={100}
                value={value}
                aria-label={t('adjust')}
                onChange={(e) => setDraft(Number(e.target.value))}
                onPointerUp={(e) => save(Number(e.currentTarget.value))}
                onKeyUp={(e) => save(Number(e.currentTarget.value))}
                onBlur={(e) => save(Number(e.currentTarget.value))}
                onKeyDown={(e) => e.stopPropagation()}
                data-widget-ui
                data-testid="progress-slider"
              />
            )}
          </div>
        )}
        {tasks && (
          <div className="mt-1 text-[12px] text-fg-muted" data-testid="progress-tasks">
            {tasks.total ? t('tasks', { done: tasks.done, total: tasks.total }) : t('noTasks')}
          </div>
        )}
        {ring && manual && (
          <div className="mt-1 flex gap-1" data-widget-ui>
            {([-5, 5] as const).map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => save(percent(saved + step))}
                aria-label={t(step < 0 ? 'less' : 'more')}
                title={t(step < 0 ? 'less' : 'more')}
                className="flex size-6 items-center justify-center rounded-md border border-border text-fg-muted hover:bg-hover touch:size-9"
                data-testid={step < 0 ? 'progress-less' : 'progress-more'}
              >
                {step < 0 ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
              </button>
            ))}
          </div>
        )}
      </div>
      {editable && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t('settings')}
              title={t('settings')}
              className="flex size-7 shrink-0 items-center justify-center rounded-md text-fg-subtle opacity-0 transition-opacity hover:bg-hover focus-visible:opacity-100 group-hover/widget:opacity-100 data-[state=open]:opacity-100 touch:size-9 touch:opacity-100 print:hidden"
              data-widget-ui
              data-testid="progress-settings"
            >
              <SlidersHorizontal className="size-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="flex w-[276px] flex-col gap-3 p-3">
            <Segmented
              label={t('source')}
              value={auto ? 'tasks' : 'manual'}
              options={[
                ['manual', t('manual')],
                ['tasks', t('fromTasks')],
              ]}
              onChange={(mode) => updateAttributes({ mode })}
              testId="progress-mode"
            />
            <Segmented
              label={t('shape')}
              value={ring ? 'ring' : 'bar'}
              options={[
                ['bar', t('bar')],
                ['ring', t('ring')],
              ]}
              onChange={(shape) => updateAttributes({ shape })}
              testId="progress-shape"
            />
            <Swatches value={color} onChange={(v) => updateAttributes({ color: v })} />
          </PopoverContent>
        </Popover>
      )}
    </NodeViewWrapper>
  );
}

export const ProgressNode = Progress.extend({
  addNodeView: () => ReactNodeViewRenderer(ProgressView, { stopEvent: stopWidgetEvents }),
});
