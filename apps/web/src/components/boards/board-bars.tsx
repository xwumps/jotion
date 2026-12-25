'use client';

import {
  BOARD_ARROWS,
  BOARD_COLORS,
  BOARD_SHAPES,
  BOARD_SIZES,
  type BoardColor,
  type BoardElement,
} from '@jotion/editor/board';
import { cn } from '@jotion/ui';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowUpRight,
  BringToFront,
  Circle,
  Copy,
  Diamond,
  FileText,
  Frame,
  ImagePlus,
  Minus,
  MoveHorizontal,
  MoveRight,
  Pencil,
  Plus,
  RectangleHorizontal,
  SendToBack,
  Spline,
  Square,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useKbd } from '@/lib/keys';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Tooltip } from '../ui/tooltip';
import { inkColor, markerColor, noteColor } from './element-view';
import type { Alignment } from './geometry';
import { BAR_TOOLS, type Styles, type ToolId } from './board-tools';

export const floating =
  'rounded-2xl bg-bg-elevated/95 shadow-popover backdrop-blur-xl pointer-events-auto';

export function BarButton({
  label,
  shortcut,
  active,
  side = 'top',
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  shortcut?: string;
  active?: boolean;
  side?: 'top' | 'bottom';
}) {
  return (
    <Tooltip label={shortcut ? `${label} (${shortcut})` : label} side={side}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-[10px] text-fg-muted transition-colors hover:bg-hover hover:text-fg active:bg-pressed disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-[18px]',
          active && 'bg-accent text-white hover:bg-accent hover:text-white',
          className,
        )}
        {...props}
      >
        {children}
      </button>
    </Tooltip>
  );
}

const Divider = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />;

const SHAPE_ICONS: Record<(typeof BOARD_SHAPES)[number], LucideIcon> = {
  rect: Square,
  round: RectangleHorizontal,
  ellipse: Circle,
  diamond: Diamond,
};
const ARROW_ICONS: Record<(typeof BOARD_ARROWS)[number], LucideIcon> = {
  none: Minus,
  end: MoveRight,
  both: MoveHorizontal,
};

function Swatches({
  value,
  note,
  marker,
  onPick,
}: {
  value: BoardColor | null;
  note?: boolean;
  marker?: boolean;
  onPick: (c: BoardColor) => void;
}) {
  const t = useTranslations('editor.colors');
  return (
    <div className="flex items-center gap-0.5" role="group">
      {BOARD_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={t(c)}
          title={t(c)}
          aria-pressed={value === c}
          onClick={() => onPick(c)}
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full',
            value === c && 'ring-2 ring-accent',
          )}
          data-testid={`board-color-${c}`}
        >
          <span
            className="size-5 rounded-full border border-black/10 transition-transform hover:scale-110 dark:border-white/15"
            style={{ background: (marker ? markerColor : note ? noteColor : inkColor)(c) }}
          />
        </button>
      ))}
    </div>
  );
}

function Sizes({
  value,
  text,
  onPick,
}: {
  value: BoardElement['size'] | null;
  text?: boolean;
  onPick: (s: BoardElement['size']) => void;
}) {
  const t = useTranslations('boards');
  return (
    <div className="flex items-center" role="group" aria-label={t(text ? 'fontSize' : 'width')}>
      {BOARD_SIZES.map((s, i) => (
        <button
          key={s}
          type="button"
          aria-label={`${t(text ? 'fontSize' : 'width')} ${s.toUpperCase()}`}
          aria-pressed={value === s}
          onClick={() => onPick(s)}
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-semibold text-fg-muted hover:bg-hover',
            value === s && 'bg-active text-fg',
          )}
          data-testid={`board-size-${s}`}
        >
          {text ? (
            s.toUpperCase()
          ) : (
            <span
              className="rounded-full bg-current"
              style={{ width: 4 + i * 4, height: 4 + i * 4 }}
            />
          )}
        </button>
      ))}
    </div>
  );
}

function LineOptions({
  el,
  onPatch,
}: {
  el: Partial<BoardElement>;
  onPatch: (p: Partial<BoardElement>) => void;
}) {
  const t = useTranslations('boards');
  return (
    <>
      {BOARD_ARROWS.map((a) => {
        const Icon = ARROW_ICONS[a];
        return (
          <BarButton
            key={a}
            label={t(`arrow.${a}`)}
            className={cn('size-8', el.arrow === a && 'bg-active text-fg')}
            onClick={() => onPatch({ arrow: a })}
          >
            <Icon />
          </BarButton>
        );
      })}
      <Divider />
      <BarButton
        label={t('curve')}
        className={cn('size-8', el.curve && 'bg-active text-fg')}
        onClick={() => onPatch({ curve: !el.curve })}
        data-testid="board-curve"
      >
        <Spline />
      </BarButton>
      <BarButton
        label={t('dash')}
        className={cn('size-8', el.dash && 'bg-active text-fg')}
        onClick={() => onPatch({ dash: !el.dash })}
      >
        <span className="text-[15px] font-bold leading-none tracking-[-1px]">┄</span>
      </BarButton>
    </>
  );
}

function ShapeOptions({
  value,
  onPick,
}: {
  value?: BoardElement['shape'];
  onPick: (s: NonNullable<BoardElement['shape']>) => void;
}) {
  const t = useTranslations('boards');
  return BOARD_SHAPES.map((s) => {
    const Icon = SHAPE_ICONS[s];
    return (
      <BarButton
        key={s}
        label={t(`shapes.${s}`)}
        className={cn('size-8', value === s && 'bg-active text-fg')}
        onClick={() => onPick(s)}
        data-testid={`board-shape-${s}`}
      >
        <Icon />
      </BarButton>
    );
  });
}

/** Schwebende Leiste unten: Werkzeuge, darüber die Optionen des gewählten Werkzeugs */
export function ToolBar({
  tool,
  styles,
  onTool,
  onStyle,
  onImage,
  onPage,
}: {
  tool: ToolId;
  styles: Styles;
  onTool: (t: ToolId) => void;
  onStyle: (tool: keyof Styles, patch: Partial<BoardElement>) => void;
  onImage: () => void;
  onPage: () => void;
}) {
  const t = useTranslations('boards');
  const key = tool in styles ? (tool as keyof Styles) : null;
  const style = key && styles[key];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-2 px-2">
      {key && style && (
        <div
          key={key}
          className={cn(
            floating,
            'jt-board-pop flex max-w-full items-center gap-1 overflow-x-auto px-2 py-1.5',
          )}
          data-testid="board-options"
        >
          {key === 'shape' && (
            <>
              <ShapeOptions value={style.shape} onPick={(shape) => onStyle(key, { shape })} />
              <Divider />
            </>
          )}
          {key === 'line' && (
            <>
              <LineOptions el={style} onPatch={(p) => onStyle(key, p)} />
              <Divider />
            </>
          )}
          <Swatches
            value={style.color}
            note={key === 'note'}
            marker={key === 'marker'}
            onPick={(color) => onStyle(key, { color })}
          />
          {(key === 'pen' || key === 'marker' || key === 'line' || key === 'text') && (
            <>
              <Divider />
              <Sizes
                value={style.size}
                text={key === 'text'}
                onPick={(size) => onStyle(key, { size })}
              />
            </>
          )}
        </div>
      )}
      <div
        className={cn(floating, 'flex max-w-full items-center gap-0.5 overflow-x-auto p-1.5')}
        role="toolbar"
        aria-label={t('toolbar')}
        data-testid="board-toolbar"
      >
        {BAR_TOOLS.map(({ id, icon, key: shortcut }) => {
          const Icon = id === 'shape' ? SHAPE_ICONS[styles.shape.shape ?? 'round'] : icon;
          return (
            <BarButton
              key={id}
              label={t(`tools.${id}`)}
              shortcut={shortcut}
              active={tool === id}
              onClick={() => onTool(id)}
              className={cn(id === 'hand' && 'hidden sm:flex')}
              data-testid={`board-tool-${id}`}
            >
              <Icon />
            </BarButton>
          );
        })}
        <Divider />
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={t('insert')}
              title={t('insert')}
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-[10px] text-fg-muted hover:bg-hover hover:text-fg',
                tool === 'frame' && 'bg-accent text-white',
              )}
              data-testid="board-insert"
            >
              <Plus className="size-[18px]" />
            </button>
          </MenuTrigger>
          <MenuContent align="end" side="top">
            <MenuItem icon={ImagePlus} onSelect={onImage} data-testid="board-insert-image">
              {t('insertImage')}
            </MenuItem>
            <MenuItem icon={FileText} onSelect={onPage} data-testid="board-insert-page">
              {t('insertPage')}
            </MenuItem>
            <MenuItem
              icon={Frame}
              shortcut="F"
              onSelect={() => onTool('frame')}
              data-testid="board-tool-frame"
            >
              {t('tools.frame')}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  );
}

const ALIGNMENTS: [Alignment, LucideIcon][] = [
  ['left', AlignStartVertical],
  ['centerX', AlignCenterVertical],
  ['right', AlignEndVertical],
  ['top', AlignStartHorizontal],
  ['centerY', AlignCenterHorizontal],
  ['bottom', AlignEndHorizontal],
  ['spreadX', AlignHorizontalDistributeCenter],
  ['spreadY', AlignVerticalDistributeCenter],
];

function same<T>(list: BoardElement[], get: (e: BoardElement) => T): T | null {
  const first = list[0] && get(list[0]);
  return first !== undefined && list.every((e) => get(e) === first) ? first : null;
}

/** Leiste über der Auswahl: nur, was für die gewählten Elemente Sinn ergibt */
export function ContextBar({
  selected,
  onPatch,
  onEdit,
  onAlign,
  onLayer,
  onDuplicate,
  onDelete,
  onOpenPage,
}: {
  selected: BoardElement[];
  onPatch: (patch: Partial<BoardElement>) => void;
  onEdit: () => void;
  onAlign: (how: Alignment) => void;
  onLayer: (where: 'front' | 'back') => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onOpenPage: (pageId: string) => void;
}) {
  const t = useTranslations('boards');
  const kbd = useKbd();
  const all = (...types: BoardElement['type'][]) => selected.every((e) => types.includes(e.type));
  const one = selected.length === 1 ? selected[0]! : null;
  const color = same(selected, (e) => e.color);
  const note = all('note');
  const popover = (label: string, trigger: ReactNode, content: ReactNode, testId: string) => (
    <Popover modal={false}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-fg-muted hover:bg-hover hover:text-fg [&_svg]:size-[17px]"
          data-testid={testId}
        >
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        className="flex items-center gap-1 p-1.5"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {content}
      </PopoverContent>
    </Popover>
  );
  const small = 'size-8 rounded-lg [&_svg]:size-[17px]';
  const ShapeIcon = SHAPE_ICONS[one?.shape ?? 'round'];
  return (
    <div
      className={cn(floating, 'jt-board-pop flex items-center gap-0.5 rounded-xl p-1')}
      data-testid="board-context"
    >
      {one?.type === 'page' && (
        <>
          <button
            type="button"
            onClick={() => onOpenPage(one.pageId!)}
            className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-medium hover:bg-hover"
            data-testid="board-open-page"
          >
            <ArrowUpRight className="size-4" />
            {t('openPage')}
          </button>
          <Divider />
        </>
      )}
      {!all('image') &&
        popover(
          t('color'),
          <span
            className="size-[18px] rounded-full border border-black/10 dark:border-white/20"
            style={{
              background:
                color === null
                  ? 'conic-gradient(var(--c-red),var(--c-yellow),var(--c-green),var(--c-blue),var(--c-red))'
                  : note
                    ? noteColor(color)
                    : inkColor(color),
            }}
          />,
          <Swatches value={color} note={note} onPick={(c) => onPatch({ color: c })} />,
          'board-color',
        )}
      {all('shape') &&
        popover(
          t('shape'),
          <ShapeIcon />,
          <>
            <ShapeOptions
              value={same(selected, (e) => e.shape) ?? undefined}
              onPick={(shape) => onPatch({ shape })}
            />
            <Divider />
            <button
              type="button"
              aria-pressed={selected.every((e) => e.fill)}
              onClick={() => onPatch({ fill: !selected.every((e) => e.fill) })}
              className={cn(
                'h-8 whitespace-nowrap rounded-lg px-2 text-[13px] hover:bg-hover',
                selected.every((e) => e.fill) && 'bg-active',
              )}
              data-testid="board-fill"
            >
              {t('fill')}
            </button>
          </>,
          'board-shape',
        )}
      {all('line') &&
        popover(
          t('lineStyle'),
          <Spline />,
          <LineOptions
            el={{
              arrow: same(selected, (e) => e.arrow) ?? undefined,
              curve: selected.every((e) => e.curve),
              dash: selected.every((e) => e.dash),
            }}
            onPatch={onPatch}
          />,
          'board-line',
        )}
      {(all('note', 'text', 'shape') || all('pen', 'line')) &&
        popover(
          t(all('pen', 'line') ? 'width' : 'fontSize'),
          <span className="text-[12px] font-semibold">
            {(same(selected, (e) => e.size) ?? '…').toUpperCase()}
          </span>,
          <Sizes
            value={same(selected, (e) => e.size)}
            text={!all('pen', 'line')}
            onPick={(size) => onPatch({ size })}
          />,
          'board-size',
        )}
      {one && ['note', 'text', 'shape', 'frame'].includes(one.type) && (
        <BarButton label={t('editText')} shortcut="Enter" className={small} onClick={onEdit}>
          <Pencil />
        </BarButton>
      )}
      {selected.length > 1 &&
        popover(
          t('align.title'),
          <AlignStartVertical />,
          <div className="grid grid-cols-4 gap-0.5">
            {ALIGNMENTS.map(([how, Icon]) => (
              <BarButton
                key={how}
                label={t(`align.${how}`)}
                className={small}
                disabled={how.startsWith('spread') && selected.length < 3}
                onClick={() => onAlign(how)}
                data-testid={`board-align-${how}`}
              >
                <Icon />
              </BarButton>
            ))}
          </div>,
          'board-align',
        )}
      <Divider />
      <BarButton
        label={t('toFront')}
        shortcut="]"
        className={cn(small, 'hidden sm:flex')}
        onClick={() => onLayer('front')}
        data-testid="board-front"
      >
        <BringToFront />
      </BarButton>
      <BarButton
        label={t('toBack')}
        shortcut="["
        className={cn(small, 'hidden sm:flex')}
        onClick={() => onLayer('back')}
      >
        <SendToBack />
      </BarButton>
      <BarButton
        label={t('duplicate')}
        shortcut={kbd('Mod+D')}
        className={small}
        onClick={onDuplicate}
        data-testid="board-duplicate"
      >
        <Copy />
      </BarButton>
      <BarButton
        label={t('delete')}
        shortcut={kbd('Del')}
        className={small}
        onClick={onDelete}
        data-testid="board-delete"
      >
        <Trash2 />
      </BarButton>
    </div>
  );
}
