'use client';

import { contentColor, Countdown, countdown, isoDay, isoTime } from '@jotion/editor';
import { cn } from '@jotion/ui';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { CalendarDays, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Calendar } from '../../ui/date-picker';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { stopWidgetEvents, Swatches, TitleInput, useEditable, widgetColor } from './shared';

const two = (n: number) => String(n).padStart(2, '0');

function CountdownView({ node, updateAttributes, editor, selected }: NodeViewProps) {
  const t = useTranslations('widgets.countdown');
  const locale = useLocale();
  const editable = useEditable(editor);
  const date = isoDay(node.attrs.date);
  const time = isoTime(node.attrs.time);
  const color = contentColor(node.attrs.color);
  const [now, setNow] = useState(() => new Date());
  const c = countdown(date, time, now);
  // Sekunden laufen nur am letzten Tag mit, sonst reicht ein Blick alle halbe Minute
  const ticking = c.phase === 'future' && c.days === 0 && Boolean(time);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ticking ? 1000 : 30_000);
    return () => clearInterval(id);
  }, [ticking]);

  const big =
    c.phase === 'open'
      ? '?'
      : c.phase === 'today'
        ? t('today')
        : ticking
          ? `${c.hours}:${two(c.minutes)}:${two(c.seconds)}`
          : String(c.days);
  const unit =
    c.phase === 'future'
      ? ticking
        ? t('left')
        : t('daysLeft', { n: c.days })
      : c.phase === 'past'
        ? t('daysAgo', { n: c.days })
        : null;
  const when = date
    ? new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
      }).format(new Date(`${date}T${time ?? '00:00'}`))
    : t('pick');
  const dateLine = (
    <>
      <CalendarDays className="size-3.5 shrink-0" />
      <span className="truncate">{when}</span>
    </>
  );

  return (
    <NodeViewWrapper
      className={cn('jt-widget jt-countdown', selected && 'is-selected')}
      data-type="countdown"
      data-id={node.attrs.id}
      data-phase={c.phase}
      style={widgetColor(color)}
      contentEditable={false}
      data-testid="countdown"
    >
      <div className="jt-countdown-value">
        <span className="jt-countdown-number" data-testid="countdown-number">
          {big}
        </span>
        {unit && <span className="text-[12px] font-medium text-fg-muted">{unit}</span>}
      </div>
      <div className="min-w-0 flex-1">
        <TitleInput
          value={String(node.attrs.title ?? '')}
          editable={editable}
          placeholder={t('title')}
          onChange={(title) => updateAttributes({ title })}
          className="text-[17px] font-semibold leading-6"
          testId="countdown-title"
        />
        {editable ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="-ml-1.5 flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[13px] text-fg-muted hover:bg-hover touch:min-h-9"
                data-widget-ui
                data-testid="countdown-date"
              >
                {dateLine}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-[276px] p-3">
              <Calendar value={date} onSelect={(d) => updateAttributes({ date: d })} />
              <div className="mt-2 flex items-center gap-2 border-t border-border pt-3 text-[13px] text-fg-muted">
                <label className="flex flex-1 items-center justify-between gap-2">
                  {t('time')}
                  <input
                    type="time"
                    value={time ?? ''}
                    onChange={(e) => updateAttributes({ time: isoTime(e.target.value) })}
                    className="h-8 rounded-lg border border-border bg-bg px-2 text-[14px] text-fg outline-none focus:border-accent"
                    data-testid="countdown-time"
                  />
                </label>
                {time && (
                  <button
                    type="button"
                    onClick={() => updateAttributes({ time: null })}
                    aria-label={t('clearTime')}
                    title={t('clearTime')}
                    className="flex size-7 items-center justify-center rounded-md hover:bg-hover"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <div className="mt-3">
                <Swatches value={color} onChange={(v) => updateAttributes({ color: v })} />
              </div>
            </PopoverContent>
          </Popover>
        ) : (
          date && (
            <div className="flex items-center gap-1.5 text-[13px] text-fg-muted">{dateLine}</div>
          )
        )}
        {c.phase === 'today' && (
          <div className="mt-0.5 text-[13px] font-medium text-[var(--w)]">
            {time ? t('reached') : t('todayHint')}
          </div>
        )}
        {c.phase === 'future' && time && !ticking && (
          <div className="mt-0.5 text-[13px] tabular-nums text-fg-muted">
            {t('rest', { hours: c.hours, minutes: c.minutes })}
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const CountdownNode = Countdown.extend({
  addNodeView: () => ReactNodeViewRenderer(CountdownView, { stopEvent: stopWidgetEvents }),
});
