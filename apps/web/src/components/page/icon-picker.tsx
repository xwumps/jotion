'use client';

import {
  PAGE_ICON_COLORS,
  type PageIcon as PageIconValue,
  type PageIconColor,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Search, Shuffle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api-client';
import { randomEmoji } from '@/lib/emojis';
import {
  matches,
  readRecentIcons,
  rememberIcon,
  useIconData,
  type EmojiData,
  type MdiEntry,
} from '@/lib/icon-data';
import { OPTION_HEX } from '@/lib/option-colors';
import { uploadImage } from '@/lib/upload';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { PageIcon } from './page-icon';
import { autoFocusSearch } from '@/lib/touch';

interface Props {
  workspaceId: string;
  onSelect: (icon: PageIconValue | null) => void;
  children: ReactNode;
  hasIcon: boolean;
  /** Von außen öffnen, z. B. aus dem Zeilenmenü einer Tabelle */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type Tab = 'emoji' | 'icons' | 'upload';
const ICON_COLOR_KEY = 'jotion.iconColor';
/** So viele Icons auf einmal zeigen; beim Scrollen kommen weitere dazu */
const ICON_PAGE = 240;

/** Icon-Auswahl: Emojis und Material Design Icons mit Suche, Zufall, eigenes Bild, entfernen. */
export function IconPicker({
  workspaceId,
  onSelect,
  children,
  hasIcon,
  open: openProp,
  onOpenChange,
}: Props) {
  const t = useTranslations('page');
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };
  const [tab, setTab] = useState<Tab>('emoji');
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const choose = (icon: PageIconValue | null) => {
    if (icon) rememberIcon(icon);
    onSelect(icon);
    setOpen(false);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const f = await uploadImage(workspaceId, file);
      choose({ type: 'file', fileId: f.id });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const switchTab = (id: Tab) => {
    setTab(id);
    if (id !== 'upload' && autoFocusSearch())
      requestAnimationFrame(() => searchRef.current?.focus());
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setQuery('');
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        className="w-[408px] max-w-[calc(100vw-16px)] p-0"
        aria-label={t('iconPicker')}
        data-testid="icon-picker"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          if (autoFocusSearch()) searchRef.current?.focus();
        }}
      >
        <div className="flex items-center gap-1 border-b border-border px-2 pt-2">
          {(['emoji', 'icons', 'upload'] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id)}
              className={cn(
                '-mb-px border-b-2 px-2 pb-2 text-[14px]',
                tab === id
                  ? 'border-fg font-medium text-fg'
                  : 'border-transparent text-fg-muted hover:text-fg',
              )}
              data-testid={`icon-tab-${id}`}
            >
              {t(id === 'emoji' ? 'emojiTab' : id === 'icons' ? 'iconsTab' : 'uploadTab')}
            </button>
          ))}
          <div className="ml-auto flex gap-1 pb-1.5">
            <button
              type="button"
              onClick={() => choose({ type: 'emoji', value: randomEmoji() })}
              className="flex h-7 items-center gap-1 rounded-md px-2 text-[13px] text-fg-muted hover:bg-hover"
              title={t('randomEmoji')}
              aria-label={t('randomEmoji')}
            >
              <Shuffle className="size-3.5" />
            </button>
            {hasIcon && (
              <button
                type="button"
                onClick={() => choose(null)}
                className="h-7 rounded-md px-2 text-[13px] text-fg-muted hover:bg-hover"
              >
                {t('removeIcon')}
              </button>
            )}
          </div>
        </div>
        {tab === 'upload' ? (
          <div className="p-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="h-8 w-full rounded-md border border-border text-[14px] hover:bg-hover disabled:opacity-60"
            >
              {uploading ? t('uploading') : t('uploadImage')}
            </button>
            <p className="mt-2 text-center text-[12px] text-fg-subtle">{t('uploadHint')}</p>
          </div>
        ) : (
          <>
            <div className="px-2 pt-2">
              <label className="flex h-8 items-center gap-2 rounded-md bg-hover px-2 text-[14px]">
                <Search className="size-4 shrink-0 text-fg-subtle" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('iconSearch')}
                  aria-label={t('iconSearch')}
                  className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
                  data-testid="icon-search"
                />
              </label>
            </div>
            {tab === 'emoji' ? (
              <EmojiGrid
                query={query}
                open={open}
                onPick={(value) => choose({ type: 'emoji', value })}
              />
            ) : (
              <IconGrid query={query} open={open} onPick={choose} />
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

const STOP_WORDS = new Set(['with', 'and', 'the', 'for', 'face', 'button', 'symbol', 'sign']);

/** Englische Wörter aus Emojis, deren deutscher Name zur Suche passt (Brücke für die MDI-Suche). */
function bridgeWords(data: EmojiData | null, query: string): string[] {
  if (!data) return [];
  const words = new Set<string>();
  for (const e of data.emojis) {
    if (!matches(e[2].toLowerCase(), query)) continue;
    for (const w of e[3].toLowerCase().split(/[^a-z]+/))
      if (w.length >= 3 && !STOP_WORDS.has(w)) words.add(w);
    if (words.size > 12) break;
  }
  return [...words];
}

const cellClass =
  'flex size-8 items-center justify-center rounded-md hover:bg-hover focus-visible:bg-hover focus-visible:outline-none';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-2">
      <div className="px-1 pb-1 text-[12px] font-medium text-fg-subtle">{title}</div>
      <div className="grid grid-cols-[repeat(auto-fill,32px)] justify-between">{children}</div>
    </div>
  );
}

function Status({ children }: { children: ReactNode }) {
  return <div className="px-2 py-8 text-center text-[13px] text-fg-subtle">{children}</div>;
}

function EmojiGrid({
  query,
  open,
  onPick,
}: {
  query: string;
  open: boolean;
  onPick: (emoji: string) => void;
}) {
  const t = useTranslations('page');
  const locale = useLocale();
  const { data, error } = useIconData<EmojiData>('emoji.json', open);
  const recent = useMemo(
    () => (open ? readRecentIcons().filter((i) => i.type === 'emoji') : []),
    [open],
  );
  const label = (e: EmojiData['emojis'][number]) => (locale === 'de' ? e[2] : e[3]);
  const q = query.trim();

  const body = (() => {
    if (error) return <Status>{t('iconsLoadError')}</Status>;
    if (!data) return <Status>{t('iconsLoading')}</Status>;
    const button = (e: EmojiData['emojis'][number]) => (
      <button
        key={e[0]}
        type="button"
        onClick={() => onPick(e[0])}
        className={cn(cellClass, 'text-[22px]')}
        title={label(e)}
        aria-label={label(e)}
      >
        {e[0]}
      </button>
    );
    if (q) {
      const hits = data.emojis.filter((e) => matches(e[4], q));
      if (!hits.length) return <Status>{t('noIconResults')}</Status>;
      return <Section title={t('emojiTab')}>{hits.map(button)}</Section>;
    }
    return (
      <>
        {recent.length > 0 && (
          <Section title={t('recent')}>
            {recent.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => onPick(r.value)}
                className={cn(cellClass, 'text-[22px]')}
                aria-label={r.value}
              >
                {r.value}
              </button>
            ))}
          </Section>
        )}
        {data.groups.map((g) => (
          <Section key={g.id} title={locale === 'de' ? g.de : g.en}>
            {data.emojis.filter((e) => e[1] === g.id).map(button)}
          </Section>
        ))}
      </>
    );
  })();
  return (
    <div className="h-[300px] overflow-y-auto p-2" data-testid="emoji-grid">
      {body}
    </div>
  );
}

function readColor(): PageIconColor {
  try {
    const c = localStorage.getItem(ICON_COLOR_KEY);
    return (PAGE_ICON_COLORS as readonly string[]).includes(c ?? '')
      ? (c as PageIconColor)
      : 'default';
  } catch {
    return 'default';
  }
}

function IconGrid({
  query,
  open,
  onPick,
}: {
  query: string;
  open: boolean;
  onPick: (icon: PageIconValue) => void;
}) {
  const t = useTranslations('page');
  const { data, error } = useIconData<MdiEntry[]>('mdi.json', open);
  const [color, setColor] = useState<PageIconColor>('default');
  const [limit, setLimit] = useState(ICON_PAGE);
  useEffect(() => setColor(readColor()), []);
  useEffect(() => setLimit(ICON_PAGE), [query]);
  const recent = useMemo(
    () => (open ? readRecentIcons().filter((i) => i.type === 'icon') : []),
    [open],
  );
  const emoji = useIconData<EmojiData>('emoji.json', open);
  const q = query.trim();
  const hits = useMemo(() => {
    if (!data) return [];
    if (!q) return data;
    const direct = data.filter((i) => matches(i[2], q));
    const extra = bridgeWords(emoji.data, q);
    if (!extra.length) return direct;
    // Deutsche Suche: englische Namen passender Emojis als weitere Suchwörter (Haus → house)
    const seen = new Set(direct.map((i) => i[0]));
    const bridged = data.filter(
      (i) => !seen.has(i[0]) && extra.some((w) => ` ${i[2]} `.includes(` ${w} `)),
    );
    return [...direct, ...bridged];
  }, [data, emoji.data, q]);

  const pickColor = (c: PageIconColor) => {
    setColor(c);
    try {
      localStorage.setItem(ICON_COLOR_KEY, c);
    } catch {
      // ohne Speicher gilt die Farbe nur bis zum Schließen
    }
  };
  const icon = (name: string, path: string): PageIconValue => ({
    type: 'icon',
    name,
    path,
    color,
  });

  return (
    <>
      <div
        className="flex items-center gap-1 px-2 pt-2"
        role="radiogroup"
        aria-label={t('iconColor')}
      >
        {PAGE_ICON_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            aria-label={t(`colors.${c}`)}
            title={t(`colors.${c}`)}
            onClick={() => pickColor(c)}
            className={cn(
              'flex size-6 items-center justify-center rounded-full',
              color === c && 'ring-2 ring-accent ring-offset-1 ring-offset-bg-elevated',
            )}
            data-testid={`icon-color-${c}`}
          >
            <span
              className={cn('size-4 rounded-full', c === 'default' && 'bg-fg-muted')}
              style={c === 'default' ? undefined : { background: OPTION_HEX[c] }}
            />
          </button>
        ))}
      </div>
      <div
        className="h-[300px] overflow-y-auto p-2"
        data-testid="mdi-grid"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight > el.scrollHeight - 200 && limit < hits.length)
            setLimit((l) => l + ICON_PAGE);
        }}
      >
        {error ? (
          <Status>{t('iconsLoadError')}</Status>
        ) : !data ? (
          <Status>{t('iconsLoading')}</Status>
        ) : !hits.length ? (
          <Status>{t('noIconResults')}</Status>
        ) : (
          <>
            {!q && recent.length > 0 && (
              <Section title={t('recent')}>
                {recent.map((r) => (
                  <button
                    key={`${r.name}:${r.color}`}
                    type="button"
                    onClick={() => onPick(r)}
                    className={cellClass}
                    title={r.name}
                    aria-label={r.name}
                  >
                    <PageIcon icon={r} size={22} />
                  </button>
                ))}
              </Section>
            )}
            <Section title={t('iconsTab')}>
              {hits.slice(0, limit).map(([name, path]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => onPick(icon(name, path))}
                  className={cellClass}
                  title={name}
                  aria-label={name}
                >
                  <PageIcon icon={icon(name, path)} size={22} />
                </button>
              ))}
            </Section>
          </>
        )}
      </div>
    </>
  );
}
