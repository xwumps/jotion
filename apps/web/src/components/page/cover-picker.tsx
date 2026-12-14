'use client';

import {
  COVER_COLORS,
  COVER_GRADIENTS,
  COVER_PATTERNS,
  type FileDto,
  type CoverCredit,
  type PageCover,
  type StockSearchDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { coverStyle } from '@/lib/covers';
import { uploadImage } from '@/lib/upload';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Spinner } from '../ui/pending';
import { autoFocusSearch } from '@/lib/touch';

type Tab = 'gallery' | 'upload' | 'images';

/** Zufälliges Cover aus der Galerie (für „Cover hinzufügen“, wie in Notion) */
export function randomCover(): PageCover {
  const all: PageCover[] = [
    ...COVER_GRADIENTS.map((value) => ({ type: 'gradient' as const, value })),
    ...COVER_COLORS.map((value) => ({ type: 'color' as const, value })),
    ...COVER_PATTERNS.map((value) => ({ type: 'pattern' as const, value })),
  ];
  return all[Math.floor(Math.random() * all.length)]!;
}

/** Suchbegriff aus dem Seitentitel (ohne Emojis und Satzzeichen) */
function titleQuery(title: string): string {
  return title
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function CoverPicker({
  workspaceId,
  onSelect,
  children,
  pageTitle = '',
  hasCover = true,
}: {
  workspaceId: string;
  onSelect: (c: PageCover | null) => void;
  children: ReactNode;
  /** Vorschläge der Bildsuche richten sich nach dem Titel */
  pageTitle?: string;
  hasCover?: boolean;
}) {
  const t = useTranslations('page');
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('gallery');

  const choose = (c: PageCover | null) => {
    onSelect(c);
    setOpen(false);
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'gallery', label: t('cover.gallery') },
    { id: 'upload', label: t('cover.upload') },
    { id: 'images', label: t('cover.images') },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex max-h-[min(480px,var(--radix-popover-content-available-height))] w-[540px] max-w-[calc(100vw-16px)] flex-col p-0"
        data-testid="cover-picker"
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 pt-1.5">
          {tabs.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setTab(x.id)}
              className={cn(
                'relative rounded-md px-2 pb-2 pt-1 text-[14px]',
                tab === x.id ? 'text-fg' : 'text-fg-muted hover:text-fg',
              )}
              data-testid={`cover-tab-${x.id}`}
              aria-pressed={tab === x.id}
            >
              {x.label}
              {tab === x.id && (
                <span className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-fg" />
              )}
            </button>
          ))}
          <div className="flex-1" />
          {hasCover && (
            <button
              type="button"
              onClick={() => choose(null)}
              className="mb-1.5 rounded-md px-2 py-1 text-[14px] text-fg-muted hover:bg-hover"
              data-testid="cover-remove"
            >
              {t('removeCover')}
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {tab === 'gallery' && <Gallery onPick={choose} />}
          {tab === 'upload' && <Upload workspaceId={workspaceId} onPick={choose} />}
          {tab === 'images' && (
            <StockImages
              workspaceId={workspaceId}
              initial={titleQuery(pageTitle)}
              onPick={choose}
            />
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Gallery({ onPick }: { onPick: (c: PageCover) => void }) {
  const t = useTranslations('page');
  const sections: { title: string; covers: PageCover[] }[] = [
    {
      title: t('cover.colors'),
      covers: COVER_COLORS.map((value) => ({ type: 'color', value })),
    },
    {
      title: t('gradients'),
      covers: COVER_GRADIENTS.map((value) => ({ type: 'gradient', value })),
    },
    {
      title: t('cover.patterns'),
      covers: COVER_PATTERNS.map((value) => ({ type: 'pattern', value })),
    },
  ];
  return (
    <div className="space-y-4">
      {sections.map((s) => (
        <section key={s.title}>
          <div className="mb-2 text-[12px] font-medium text-fg-subtle">{s.title}</div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {s.covers.map((c) => {
              const key = `${c.type}-${'value' in c ? c.value : ''}`;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onPick(c)}
                  className="h-16 rounded-md ring-offset-2 ring-offset-bg-elevated transition-shadow hover:ring-2 hover:ring-accent"
                  style={coverStyle(c)}
                  aria-label={'value' in c ? c.value : ''}
                  data-testid="cover-option"
                  data-cover={key}
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Upload({ workspaceId, onPick }: { workspaceId: string; onPick: (c: PageCover) => void }) {
  const t = useTranslations('page');
  const [uploading, setUploading] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const f = await uploadImage(workspaceId, file);
      onPick({ type: 'file', fileId: f.id, positionY: 50 });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void onFile(e.dataTransfer.files[0]);
      }}
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-8 text-center',
        over && 'border-accent bg-hover',
      )}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
        data-testid="cover-file"
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => fileRef.current?.click()}
        className="h-8 w-full max-w-[320px] rounded-md border border-border text-[14px] hover:bg-hover disabled:opacity-60"
      >
        {uploading ? t('uploading') : t('uploadImage')}
      </button>
      <p className="text-[12px] text-fg-subtle">{t('cover.uploadHint')}</p>
    </div>
  );
}

function StockImages({
  workspaceId,
  initial,
  onPick,
}: {
  workspaceId: string;
  initial: string;
  onPick: (c: PageCover) => void;
}) {
  const t = useTranslations('page');
  const [input, setInput] = useState(initial);
  const [query, setQuery] = useState(initial || t('cover.defaultQuery'));
  const [importing, setImporting] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocusSearch()) searchRef.current?.focus();
  }, []);
  useEffect(() => {
    const id = setTimeout(() => {
      const q = input.trim();
      if (q) setQuery(q);
    }, 400);
    return () => clearTimeout(id);
  }, [input]);

  const results = useInfiniteQuery({
    queryKey: ['stock', query],
    queryFn: ({ pageParam }) =>
      apiGet<StockSearchDto>(
        `/stock/images?q=${encodeURIComponent(query)}&page=${String(pageParam)}`,
      ),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.hasMore && all.length < 5 ? all.length + 1 : undefined),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const images = results.data?.pages.flatMap((p) => p.results) ?? [];

  const pick = async (id: string) => {
    setImporting(id);
    try {
      const res = await apiPost<{ file: FileDto; credit: CoverCredit }>(
        `/workspaces/${workspaceId}/stock/import`,
        { id },
      );
      onPick({ type: 'file', fileId: res.file.id, positionY: 50, credit: res.credit });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setImporting(null);
    }
  };

  return (
    <div>
      <div className="mb-3 flex items-center gap-2 rounded-md border border-border px-2 py-1">
        <Search className="size-3.5 shrink-0 text-fg-subtle" />
        <input
          ref={searchRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('cover.searchImages')}
          aria-label={t('cover.searchImages')}
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle"
          data-testid="cover-search"
        />
      </div>
      {initial !== '' && input === initial && (
        <p className="mb-2 text-[12px] text-fg-subtle">
          {t('cover.suggestions', { title: initial })}
        </p>
      )}
      {results.isError ? (
        <p className="py-6 text-center text-[13px] text-fg-muted" data-testid="cover-stock-error">
          {errorMessage(results.error)}
        </p>
      ) : results.isPending ? (
        <div className="flex justify-center py-8">
          <Spinner className="size-5" />
        </div>
      ) : images.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-fg-muted">{t('cover.noImages')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {images.map((img) => (
            <button
              key={img.id}
              type="button"
              disabled={importing !== null}
              onClick={() => void pick(img.id)}
              className="group relative h-[88px] overflow-hidden rounded-md bg-hover ring-offset-2 ring-offset-bg-elevated hover:ring-2 hover:ring-accent disabled:cursor-wait"
              title={[img.credit.title, img.credit.author].filter(Boolean).join(' · ')}
              data-testid="cover-stock-image"
            >
              {/* Vorschau direkt von Openverse; gespeichert wird beim Wählen eine eigene Kopie */}
              <img
                src={img.thumb}
                alt={img.credit.title ?? ''}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="size-full object-cover"
              />
              {img.credit.author && (
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-3 text-left text-[11px] text-white opacity-0 group-hover:opacity-100">
                  {img.credit.author}
                </span>
              )}
              {importing === img.id && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <Spinner className="size-5 text-white" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {results.hasNextPage && (
        <button
          type="button"
          onClick={() => void results.fetchNextPage()}
          disabled={results.isFetchingNextPage}
          className="mt-3 h-8 w-full rounded-md text-[13px] text-fg-muted hover:bg-hover"
        >
          {t('cover.more')}
        </button>
      )}
      <p className="mt-3 text-[11px] text-fg-subtle">{t('cover.openverse')}</p>
    </div>
  );
}
