'use client';

import type { FileItemDto } from '@jotion/shared';
import * as D from '@radix-ui/react-dialog';
import { cn } from '@jotion/ui';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileInput,
  FileSymlink,
  X,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ComponentType, type PointerEvent } from 'react';
import { formatBytes } from '@/lib/upload';
import { downloadHref, KIND_STYLE, startDownload, type FileActions } from './use-files';

/** Ab dieser Strecke in px gilt Wischen als Blättern oder (nach unten) als Schließen */
const SWIPE = 60;

/** Vollbild-Betrachter: Pfeiltasten, Wischen, Herunterladen und Sprung zur Seite */
export function FileViewer({
  items,
  index,
  total,
  actions,
  onIndex,
  onClose,
}: {
  items: FileItemDto[];
  index: number;
  /** Zahl aller Dateien, falls noch nicht alle geladen sind; null: unbekannt */
  total: number | null;
  actions: FileActions;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('files');
  const locale = useLocale();
  const format = useFormatter();
  const file = items[index]!;
  const [move, setMove] = useState({ x: 0, y: 0 });
  const start = useRef<{ x: number; y: number } | null>(null);
  const name = file.name ?? t('unnamed');

  const go = (step: number) => {
    if (items[index + step]) onIndex(index + step);
  };

  // Nachbarn vorladen, damit Blättern sofort das Bild zeigt
  useEffect(() => {
    for (const f of [items[index + 1], items[index - 1]])
      if (f?.kind === 'image') new Image().src = f.url;
  }, [items, index]);

  const swipe = {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'touch' && e.isPrimary) start.current = { x: e.clientX, y: e.clientY };
      // Zweiter Finger: vergrößern statt wischen
      if (!e.isPrimary) {
        start.current = null;
        setMove({ x: 0, y: 0 });
      }
    },
    onPointerMove: (e: PointerEvent) => {
      if (!start.current || !e.isPrimary) return;
      const x = e.clientX - start.current.x;
      const y = e.clientY - start.current.y;
      setMove(Math.abs(x) > Math.abs(y) ? { x, y: 0 } : { x: 0, y: Math.max(0, y) });
    },
    onPointerUp: () => {
      if (!start.current) return;
      start.current = null;
      setMove({ x: 0, y: 0 });
      if (move.y > SWIPE * 1.5) onClose();
      else if (Math.abs(move.x) > SWIPE) go(move.x < 0 ? 1 : -1);
    },
    onPointerCancel: () => {
      start.current = null;
      setMove({ x: 0, y: 0 });
    },
  };

  return (
    <D.Root open onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/95" />
        <D.Content
          className="fixed inset-0 z-40 flex flex-col text-white outline-none"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          onKeyDown={(e) => {
            // Im Player spulen die Pfeiltasten
            if (e.target instanceof HTMLMediaElement) return;
            if (e.key === 'ArrowRight') go(1);
            if (e.key === 'ArrowLeft') go(-1);
          }}
          data-testid="file-viewer"
          data-name={name}
        >
          <header className="flex h-14 shrink-0 items-center gap-1 px-2 pt-[env(safe-area-inset-top)] sm:px-4">
            <div className="min-w-0 flex-1 px-2">
              <D.Title className="truncate text-[14px] font-medium">{name}</D.Title>
              <p className="truncate text-[12px] text-white/60">
                {[
                  total !== null && t('position', { index: index + 1, total }),
                  formatBytes(file.size, locale),
                  format.dateTime(new Date(file.createdAt), { dateStyle: 'medium' }),
                  file.pages[0] && (file.pages[0].title || t('untitled')),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {file.pages.length > 0 && (
              <Action
                icon={FileSymlink}
                label={t('goToPage')}
                onClick={() => {
                  onClose();
                  actions.openPage(file);
                }}
                testId="file-viewer-page"
              />
            )}
            <Action
              icon={FileInput}
              label={t('insert')}
              onClick={() => {
                onClose();
                void actions.insert(file);
              }}
              testId="file-viewer-insert"
            />
            <Action
              icon={Download}
              label={t('download')}
              onClick={() => startDownload(downloadHref(file))}
              testId="file-viewer-download"
            />
            <Action icon={X} label={t('close')} onClick={onClose} testId="file-viewer-close" />
          </header>
          <div
            className="relative flex min-h-0 flex-1 touch-pinch-zoom items-center justify-center overflow-hidden px-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-16"
            {...swipe}
            onClick={(e) => e.target === e.currentTarget && onClose()}
            data-testid="file-viewer-stage"
          >
            <div
              key={file.id}
              className={cn(
                'flex size-full items-center justify-center motion-safe:animate-[jt-file-in_160ms_ease-out]',
                !move.x && !move.y && 'transition-transform duration-200',
              )}
              style={{ transform: `translate(${move.x}px, ${move.y}px)` }}
              onClick={(e) => e.target === e.currentTarget && onClose()}
            >
              <Preview file={file} name={name} />
            </div>
            <Arrow
              side="left"
              label={t('previous')}
              hidden={index === 0}
              onClick={() => go(-1)}
              testId="file-viewer-previous"
            />
            <Arrow
              side="right"
              label={t('next')}
              hidden={index >= items.length - 1}
              onClick={() => go(1)}
              testId="file-viewer-next"
            />
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Preview({ file, name }: { file: FileItemDto; name: string }) {
  const t = useTranslations('files');
  const [broken, setBroken] = useState(false);
  const { icon: Icon, color } = KIND_STYLE[file.kind];
  const fail = () => setBroken(true);
  if (!broken && file.kind === 'image')
    return (
      // eigene Datei
      <img
        src={file.url}
        alt={name}
        width={file.width ?? undefined}
        height={file.height ?? undefined}
        draggable={false}
        onError={fail}
        className="h-auto max-h-full w-auto max-w-full select-none rounded-md bg-contain bg-center bg-no-repeat object-contain"
        // Das kleine Bild steht schon da, während das große lädt
        style={{ backgroundImage: `url(${file.url}?thumb=1)` }}
        data-testid="file-viewer-image"
      />
    );
  if (!broken && file.kind === 'video')
    return (
      <video
        src={file.url}
        controls
        autoPlay
        playsInline
        onError={fail}
        className="max-h-full max-w-full rounded-md bg-black"
        data-testid="file-viewer-video"
      />
    );
  if (file.kind === 'pdf')
    return (
      <div className="flex size-full max-w-[1000px] flex-col items-center gap-2">
        <iframe
          src={`${file.url}?inline=1`}
          title={name}
          className="min-h-0 w-full flex-1 rounded-md bg-white"
          data-testid="file-viewer-pdf"
        />
        {/* Handys zeigen PDFs nicht überall eingebettet */}
        <a
          href={`${file.url}?inline=1`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-white/75 hover:bg-white/10 hover:text-white"
        >
          <ExternalLink className="size-4" />
          {t('openTab')}
        </a>
      </div>
    );
  return (
    <div className="flex w-full max-w-[420px] flex-col items-center gap-5 rounded-2xl bg-white/10 p-8 text-center">
      <span
        className="flex size-20 items-center justify-center rounded-2xl"
        style={{ background: `var(--cb-${color})`, color: `var(--c-${color})` }}
      >
        <Icon className="size-9" strokeWidth={1.6} />
      </span>
      <span className="w-full break-words text-[15px] font-medium">{name}</span>
      {!broken && file.kind === 'audio' ? (
        <audio
          src={file.url}
          controls
          autoPlay
          onError={fail}
          className="w-full"
          data-testid="file-viewer-audio"
        />
      ) : (
        <>
          <p className="text-[13px] text-white/70">{t('noPreview')}</p>
          <a
            href={downloadHref(file)}
            className="flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-[14px] font-medium text-black hover:bg-white/90"
          >
            <Download className="size-4" />
            {t('download')}
          </a>
        </>
      )}
    </div>
  );
}

const round =
  'flex size-10 shrink-0 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white';

function Action({
  icon: Icon,
  label,
  onClick,
  testId,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={round}
      data-testid={testId}
    >
      <Icon className="size-5" />
    </button>
  );
}

function Arrow({
  side,
  label,
  hidden,
  onClick,
  testId,
}: {
  side: 'left' | 'right';
  label: string;
  hidden: boolean;
  onClick: () => void;
  testId: string;
}) {
  if (hidden) return null;
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        round,
        'absolute top-1/2 size-11 -translate-y-1/2 bg-black/40',
        side === 'left' ? 'left-2 sm:left-3' : 'right-2 sm:right-3',
      )}
      data-testid={testId}
    >
      <Icon className="size-6" />
    </button>
  );
}
