'use client';

import type { SmartActionInput, SmartDomain, SmartEntityDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  AppWindow,
  ArrowDownToLine,
  ArrowUpToLine,
  Blinds,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  DoorOpen,
  Droplets,
  Fan,
  Gauge,
  Lightbulb,
  Lock,
  LockOpen,
  Minus,
  Moon,
  Pause,
  Play,
  Plug,
  Plus,
  Radar,
  ScrollText,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Speaker,
  Square,
  Sun,
  Thermometer,
  ToggleRight,
  User,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ToolColor } from '@/lib/tools';
import { IconButton } from '../../ui/icon-button';
import { Sparkline } from '../charts/trend-chart';

const LOOK: Record<SmartDomain, [LucideIcon, ToolColor]> = {
  light: [Lightbulb, 'yellow'],
  switch: [Plug, 'green'],
  input_boolean: [ToggleRight, 'green'],
  fan: [Fan, 'blue'],
  scene: [Sparkles, 'purple'],
  script: [ScrollText, 'purple'],
  cover: [Blinds, 'blue'],
  climate: [Thermometer, 'orange'],
  media_player: [Speaker, 'pink'],
  sensor: [Gauge, 'blue'],
  binary_sensor: [Radar, 'brown'],
  weather: [CloudSun, 'blue'],
  person: [User, 'green'],
  lock: [Lock, 'red'],
  alarm_control_panel: [ShieldCheck, 'red'],
};
const SENSOR_ICONS: Record<string, LucideIcon> = {
  temperature: Thermometer,
  humidity: Droplets,
  moisture: Droplets,
  power: Zap,
  energy: Zap,
  window: AppWindow,
  door: DoorOpen,
  opening: DoorOpen,
  garage_door: DoorOpen,
};
const WEATHER_ICONS: Record<string, LucideIcon> = {
  sunny: Sun,
  'clear-night': Moon,
  cloudy: Cloud,
  fog: CloudFog,
  rainy: CloudRain,
  pouring: CloudRain,
  hail: CloudRain,
  snowy: CloudSnow,
  'snowy-rainy': CloudSnow,
  lightning: CloudLightning,
  'lightning-rainy': CloudLightning,
  windy: Wind,
  'windy-variant': Wind,
};

export function smartLook(e: Pick<SmartEntityDto, 'domain'> & Partial<SmartEntityDto>) {
  const [base, color] = LOOK[e.domain];
  const icon =
    e.domain === 'weather'
      ? WEATHER_ICONS[e.state ?? '']
      : e.domain === 'lock' && e.state === 'unlocked'
        ? LockOpen
        : SENSOR_ICONS[e.deviceClass ?? ''];
  return { Icon: icon ?? base, color };
}

/** Eingeschaltet, offen, zu Hause: Kachel leuchtet */
function isActive(e: SmartEntityDto): boolean {
  switch (e.domain) {
    case 'cover':
      return e.state !== 'closed' && e.state !== 'unavailable';
    case 'climate':
      return e.state === 'heating' || e.state === 'cooling';
    case 'media_player':
      return e.state === 'playing';
    case 'person':
      return e.state === 'home';
    case 'lock':
      return e.state === 'unlocked';
    case 'alarm_control_panel':
      return e.state === 'triggered';
    case 'weather':
      return e.state !== 'unavailable';
    default:
      return e.state === 'on';
  }
}

const CLASS_GROUP: Record<string, string> = {
  window: 'opening',
  door: 'opening',
  garage_door: 'opening',
  opening: 'opening',
  motion: 'motion',
  occupancy: 'motion',
  presence: 'motion',
  smoke: 'alarm',
  gas: 'alarm',
  moisture: 'alarm',
  problem: 'alarm',
  safety: 'alarm',
  tamper: 'alarm',
};

/** Zustand als Text; was Jotion nicht kennt, steht da wie in Home Assistant */
export function useSmartText() {
  const t = useTranslations('smartHome.states');
  const locale = useLocale();
  const format = (n: number, digits = 1) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  const known = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback);
  const text = (e: SmartEntityDto): string => {
    if (e.state === 'unavailable' || (e.state === 'unknown' && e.domain !== 'scene'))
      return t('unavailable');
    switch (e.domain) {
      case 'light':
        return e.state === 'on' && e.level !== null ? `${e.level} %` : known(e.state, e.state);
      case 'scene':
      case 'script':
        return e.state === 'on' ? t('running') : t('run');
      case 'cover':
        return e.level !== null && e.level > 0 && e.level < 100 && e.state === 'open'
          ? t('openPercent', { level: e.level })
          : known(e.state, e.state);
      case 'media_player':
        return (e.state !== 'off' && e.media) || known(e.state, e.state);
      case 'sensor': {
        if (e.deviceClass === 'timestamp' && !Number.isNaN(Date.parse(e.state)))
          return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(
            new Date(e.state),
          );
        const n = e.state.trim() ? Number(e.state) : NaN;
        return `${Number.isFinite(n) ? format(n, 2) : e.state}${e.unit ? ` ${e.unit}` : ''}`;
      }
      case 'binary_sensor':
        return known(`${CLASS_GROUP[e.deviceClass ?? ''] ?? 'binary'}_${e.state}`, e.state);
      default:
        return known(e.state, e.state);
    }
  };
  const degrees = (n: number, unit: string | null) => `${format(n)} ${unit ?? '°C'}`;
  return { text, degrees };
}

/** Regler, der erst beim Loslassen sendet */
export function Slider({
  value,
  label,
  onCommit,
}: {
  value: number;
  label: string;
  onCommit: (v: number) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(value);
  useEffect(() => setNow(value), [value]);
  // React meldet mit onChange jede Bewegung; das Ereignis „change“ des Browsers nur das Ende
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const done = () => onCommit(Number(el.value));
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, [onCommit]);
  return (
    <input
      ref={ref}
      type="range"
      min={0}
      max={100}
      value={now}
      onChange={(e) => setNow(Number(e.target.value))}
      aria-label={label}
      aria-valuetext={`${now} %`}
      className="jt-range relative"
      style={{ ['--fill' as string]: `${now}%` }}
      data-testid="smart-slider"
    />
  );
}

/** Ein Gerät: Antippen schaltet, darunter je nach Art Regler oder Knöpfe */
export function SmartTile({
  entity: e,
  history,
  onAct,
  editor,
}: {
  entity: SmartEntityDto;
  history?: number[];
  onAct: (input: SmartActionInput) => void;
  /** Knöpfe beim Anpassen; ersetzt die Bedienung */
  editor?: ReactNode;
}) {
  const t = useTranslations('smartHome');
  const { text, degrees } = useSmartText();
  const { Icon, color } = smartLook(e);
  const on = isActive(e);
  const can = (a: SmartActionInput['action']) => !editor && e.actions.includes(a);
  const media = e.domain === 'media_player';
  const tap: SmartActionInput | null = media
    ? e.state === 'playing'
      ? can('pause')
        ? { action: 'pause' }
        : null
      : can('play')
        ? { action: 'play' }
        : null
    : can('off') && e.state === 'on'
      ? { action: 'off' }
      : can('on')
        ? { action: 'on' }
        : null;
  const runs = e.domain === 'scene' || e.domain === 'script';
  // Kurzes Aufleuchten: Szenen haben keinen Zustand, der sich sichtbar ändert
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(false), 900);
    return () => clearTimeout(timer);
  }, [flash]);

  const round = 'size-9 touch:size-10 bg-hover hover:bg-active';
  const button = (action: 'open' | 'close' | 'stop' | 'previous' | 'next', I: LucideIcon) =>
    can(action) && (
      <IconButton
        className={round}
        aria-label={`${e.name}: ${t(`actions.${action}`)}`}
        onClick={() => onAct({ action })}
        data-testid={`smart-${action}`}
      >
        <I />
      </IconButton>
    );
  const step = e.step && e.step > 0 ? e.step : 0.5;
  const warmer = (by: number) => {
    const next = Math.round((e.target! + by) * 100) / 100;
    if (next >= (e.min ?? 7) && next <= (e.max ?? 35))
      onAct({ action: 'temperature', value: next });
  };
  const big =
    e.state === 'unavailable'
      ? null
      : e.domain === 'sensor'
        ? text(e)
        : (e.domain === 'weather' || e.domain === 'climate') && e.temperature !== null
          ? degrees(e.temperature, e.unit)
          : null;

  return (
    <div
      className={cn(
        'jt-app-card jt-tile relative flex min-h-[136px] min-w-0 flex-col p-3.5',
        e.state === 'unavailable' && 'opacity-60',
      )}
      style={{ ['--app' as string]: `var(--c-${color})` }}
      data-on={on || flash}
      data-testid="smart-tile"
      data-id={e.id}
    >
      {tap && (
        <button
          type="button"
          className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label={runs ? `${e.name}: ${t('states.run')}` : e.name}
          aria-pressed={runs ? undefined : on}
          onClick={() => {
            if (runs) setFlash(true);
            onAct(tap);
          }}
          data-testid="smart-toggle"
        />
      )}
      <div className="pointer-events-none flex items-start justify-between gap-2">
        <span className="jt-app-icon size-9 rounded-full" aria-hidden>
          <Icon className={cn('size-5', e.domain === 'fan' && on && 'animate-spin')} />
        </span>
        {big && (
          <span
            className="min-w-0 truncate text-[20px] font-semibold tabular-nums tracking-tight"
            data-testid="smart-value"
          >
            {big}
          </span>
        )}
      </div>
      <div className="pointer-events-none mt-auto pt-3">
        <div className="truncate text-[14px] font-medium" title={e.name}>
          {e.name}
        </div>
        {!(big && e.domain === 'sensor') && (
          <div
            className={cn('truncate text-[12.5px]', on ? 'text-fg' : 'text-fg-muted')}
            data-testid="smart-state"
          >
            {text(e)}
            {e.domain === 'weather' && e.humidity !== null && ` · ${e.humidity} %`}
          </div>
        )}
      </div>
      {editor}
      {!editor && e.domain === 'sensor' && history && history.length > 1 && (
        <div className="pointer-events-none mt-1" title={t('lastDay')}>
          <Sparkline values={history} color="var(--app)" />
        </div>
      )}
      {can('brightness') && (
        <SliderRow
          entity={e}
          action="brightness"
          value={e.state === 'on' ? (e.level ?? 0) : 0}
          onAct={onAct}
        />
      )}
      {can('volume') && <SliderRow entity={e} action="volume" value={e.level ?? 0} onAct={onAct} />}
      {can('position') && (
        <SliderRow entity={e} action="position" value={e.level ?? 0} onAct={onAct} />
      )}
      {(can('open') || can('close')) && (
        <div className="relative mt-1 flex gap-1.5">
          {button('open', ArrowUpToLine)}
          {button('stop', Square)}
          {button('close', ArrowDownToLine)}
        </div>
      )}
      {media && !editor && e.state !== 'off' && (can('previous') || can('next')) && (
        <div className="relative mt-1 flex gap-1.5">
          {button('previous', SkipBack)}
          {tap && (
            <IconButton
              className={round}
              aria-label={`${e.name}: ${t(`actions.${tap.action === 'pause' ? 'pause' : 'play'}`)}`}
              onClick={() => onAct(tap)}
            >
              {tap.action === 'pause' ? <Pause /> : <Play />}
            </IconButton>
          )}
          {button('next', SkipForward)}
        </div>
      )}
      {can('temperature') && e.target !== null && (
        <div className="relative mt-1.5 flex items-center justify-between gap-1">
          <IconButton
            className={round}
            aria-label={`${e.name}: ${t('actions.colder')}`}
            onClick={() => warmer(-step)}
            data-testid="smart-colder"
          >
            <Minus />
          </IconButton>
          <span className="text-[14px] font-semibold tabular-nums" data-testid="smart-target">
            {degrees(e.target, e.unit)}
          </span>
          <IconButton
            className={round}
            aria-label={`${e.name}: ${t('actions.warmer')}`}
            onClick={() => warmer(step)}
            data-testid="smart-warmer"
          >
            <Plus />
          </IconButton>
        </div>
      )}
    </div>
  );
}

function SliderRow({
  entity,
  action,
  value,
  onAct,
}: {
  entity: SmartEntityDto;
  action: 'brightness' | 'volume' | 'position';
  value: number;
  onAct: (input: SmartActionInput) => void;
}) {
  const t = useTranslations('smartHome.actions');
  return (
    <div className="mt-1">
      <Slider
        value={value}
        label={`${entity.name}: ${t(action)}`}
        onCommit={(v) => onAct({ action, value: v })}
      />
    </div>
  );
}

/** Raster der Kacheln; die Spalten richten sich nach dem Platz (App und Startseite) */
export const tileGrid = 'grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2.5 sm:gap-3';
