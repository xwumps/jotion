'use client';

import type { ExerciseKind, TrainingSet } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Minus, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type InputHTMLAttributes } from 'react';
import { clock, parseDuration, parseNumber } from '@/lib/training';

type ValueProps = {
  value: number | undefined;
  onChange: (v: number) => void;
  min?: number;
  max: number;
  /** Nachkommastellen; 0 nur ganze Zahlen */
  digits?: number;
  /** Als Uhrzeit (Minuten:Sekunden) zeigen und lesen; der Wert sind Sekunden */
  time?: boolean;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Zahlenfeld mit Komma oder Punkt; Unlesbares springt beim Verlassen zurück */
export function NumberInput({
  value,
  onChange,
  min = 0,
  max,
  digits = 0,
  time,
  ...rest
}: ValueProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'>) {
  const locale = useLocale();
  const [text, setText] = useState<string | null>(null);
  const shown =
    value === undefined
      ? ''
      : time
        ? clock(value)
        : value.toLocaleString(locale, { maximumFractionDigits: digits, useGrouping: false });
  return (
    <input
      type="text"
      inputMode={time ? 'text' : digits ? 'decimal' : 'numeric'}
      autoComplete="off"
      value={text ?? shown}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        const v = time ? parseDuration(e.target.value) : parseNumber(e.target.value);
        // Schon beim Tippen übernehmen: Wer danach gleich abhakt, verliert nichts
        if (v !== null && v >= min && v <= max) onChange(Number(v.toFixed(digits)));
      }}
      onBlur={() => setText(null)}
      {...rest}
    />
  );
}

function Stepper({
  label,
  step,
  testId,
  ...value
}: ValueProps & { label: string; step: number; testId: string }) {
  const t = useTranslations('training');
  const { min = 0, max, digits = 0 } = value;
  const move = (by: number) =>
    value.onChange(Number(clamp((value.value ?? 0) + by, min, max).toFixed(digits)));
  const button =
    'flex size-12 shrink-0 items-center justify-center rounded-xl bg-hover text-fg active:bg-pressed touch:size-13';
  return (
    <div className="min-w-0 flex-1">
      <span className="mb-1 block text-center text-[12px] text-fg-muted">{label}</span>
      <div className="flex items-center justify-center gap-1">
        <button
          type="button"
          className={button}
          onClick={() => move(-step)}
          aria-label={t('less', { field: label })}
          data-testid={`${testId}-less`}
        >
          <Minus className="size-5" />
        </button>
        <NumberInput
          {...value}
          aria-label={label}
          className="h-12 w-full min-w-0 max-w-[110px] rounded-lg bg-transparent text-center text-[24px] font-bold tabular-nums outline-none focus:bg-hover"
          data-testid={testId}
        />
        <button
          type="button"
          className={button}
          onClick={() => move(step)}
          aria-label={t('more', { field: label })}
          data-testid={`${testId}-more`}
        >
          <Plus className="size-5" />
        </button>
      </div>
    </div>
  );
}

/** Große Felder für einen Satz, passend zur Art der Übung */
export function SetFields({
  kind,
  set,
  onChange,
  className,
}: {
  kind: ExerciseKind;
  set: TrainingSet;
  onChange: (patch: Partial<TrainingSet>) => void;
  className?: string;
}) {
  const t = useTranslations('training.fields');
  return (
    <div className={cn('flex gap-3', className)}>
      {kind === 'weight' && (
        <Stepper
          label={t('weight')}
          value={set.weight}
          step={2.5}
          digits={2}
          max={1000}
          onChange={(weight) => onChange({ weight })}
          testId="training-weight"
        />
      )}
      {(kind === 'weight' || kind === 'reps') && (
        <Stepper
          label={t('reps')}
          value={set.reps}
          step={1}
          max={1000}
          onChange={(reps) => onChange({ reps })}
          testId="training-reps"
        />
      )}
      {kind === 'time' && (
        <Stepper
          label={t('seconds')}
          value={set.seconds}
          step={5}
          min={1}
          max={86_400}
          onChange={(seconds) => onChange({ seconds })}
          testId="training-seconds"
        />
      )}
      {kind === 'distance' && (
        <>
          <Stepper
            label={t('meters')}
            value={set.meters === undefined ? undefined : set.meters / 1000}
            step={0.1}
            digits={3}
            min={0.01}
            max={1000}
            onChange={(km) => onChange({ meters: Math.round(km * 1000) })}
            testId="training-km"
          />
          <Stepper
            label={t('duration')}
            value={set.seconds}
            step={30}
            min={1}
            max={86_400}
            time
            onChange={(seconds) => onChange({ seconds })}
            testId="training-time"
          />
        </>
      )}
    </div>
  );
}
