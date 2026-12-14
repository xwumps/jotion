'use client';

import type { PageCover as Cover } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { coverStyle } from '@/lib/covers';
import { CoverPicker } from './cover-picker';

const btn =
  'flex h-7 items-center px-2 text-[12px] text-fg-muted hover:bg-hover hover:text-fg transition-colors';

/**
 * 1.3.6: Cover einer Seite mit Leiste wie in Notion: Ändern, Neu positionieren (nur Bilder,
 * durch Ziehen), Herunterladen. Stockbilder zeigen ihre Herkunft.
 */
export function PageCoverView({
  cover,
  workspaceId,
  pageTitle,
  editable,
  onChange,
}: {
  cover: Cover;
  workspaceId: string;
  pageTitle: string;
  editable: boolean;
  onChange: (cover: Cover | null) => void;
}) {
  const t = useTranslations('page');
  const [hover, setHover] = useState(false);
  const [draftY, setDraftY] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const natural = useRef<{ w: number; h: number } | null>(null);
  const drag = useRef<{ y: number; start: number } | null>(null);
  const isFile = cover.type === 'file';
  const repositioning = draftY !== null;
  // Gespeicherte Position bis zur Antwort des Servers halten, sonst springt das Bild kurz zurück
  const [savedY, setSavedY] = useState<number | null>(null);
  useEffect(() => setSavedY(null), [cover]);
  const shownY = draftY ?? savedY;

  // Bildgröße für die Umrechnung von Pixeln in Prozent
  useEffect(() => {
    if (!repositioning || cover.type !== 'file') return;
    const img = new Image();
    img.onload = () => (natural.current = { w: img.naturalWidth, h: img.naturalHeight });
    img.src = `/api/files/${cover.fileId}`;
  }, [repositioning, cover]);

  /** Überstand des Bilds über die Cover-Höhe (bei background-size: cover) */
  const overflow = (): number => {
    const box = boxRef.current;
    const n = natural.current;
    if (!box || !n) return 0;
    const scale = Math.max(box.clientWidth / n.w, box.clientHeight / n.h);
    return n.h * scale - box.clientHeight;
  };

  const style =
    isFile && shownY !== null
      ? { ...coverStyle(cover), backgroundPosition: `center ${shownY}%` }
      : coverStyle(cover);

  return (
    <div
      ref={boxRef}
      className={cn(
        'group relative h-[30vh] min-h-[160px] w-full select-none',
        repositioning && 'cursor-move touch-none',
      )}
      style={style}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDown={(e) => {
        // Knöpfe der Leiste nicht als Ziehen werten
        if (!repositioning || (e.target as HTMLElement).closest('button, a')) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, start: draftY };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!repositioning || !d) return;
        const over = overflow();
        if (over <= 0) return;
        // Nach unten ziehen zeigt den oberen Teil des Bilds
        const next = d.start - ((e.clientY - d.y) / over) * 100;
        setDraftY(Math.round(Math.min(100, Math.max(0, next)) * 10) / 10);
      }}
      onPointerUp={() => (drag.current = null)}
      data-testid="page-cover"
      data-position={isFile ? (shownY ?? cover.positionY) : undefined}
    >
      {repositioning && (
        <span className="pointer-events-none absolute left-1/2 z-20 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-black/50 px-3 py-1.5 text-[13px] text-white">
          {t('cover.dragHint')}
        </span>
      )}
      {cover.type === 'file' && cover.credit && !repositioning && (
        <a
          href={cover.credit.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={cn(
            'absolute bottom-3 left-3 z-20 max-w-[60%] truncate rounded bg-black/40 px-1.5 py-0.5 text-[11px] text-white/90 transition-opacity hover:text-white',
            hover ? 'opacity-100' : 'opacity-0 focus:opacity-100 touch:opacity-100',
          )}
          data-testid="cover-credit"
        >
          {[cover.credit.author, cover.credit.license].filter(Boolean).join(' · ') ||
            t('cover.source')}
        </a>
      )}
      {editable && (
        <div
          className={cn(
            // z-20: Der Seitenkopf mit Icon ragt in das Cover hinein und läge sonst über der Leiste
            'absolute bottom-3 right-3 z-20 flex overflow-hidden rounded-md bg-bg-elevated/95 shadow-sm transition-opacity',
            hover || repositioning
              ? 'opacity-100'
              : 'opacity-0 focus-within:opacity-100 touch:opacity-100',
          )}
          data-testid="cover-toolbar"
        >
          {repositioning ? (
            <>
              <button
                type="button"
                className={btn}
                onClick={() => {
                  if (cover.type === 'file' && draftY !== null && draftY !== cover.positionY) {
                    setSavedY(draftY);
                    onChange({ ...cover, positionY: draftY });
                  }
                  setDraftY(null);
                }}
                data-testid="cover-save-position"
              >
                {t('cover.savePosition')}
              </button>
              <span className="w-px bg-border" />
              <button type="button" className={btn} onClick={() => setDraftY(null)}>
                {t('cover.cancel')}
              </button>
            </>
          ) : (
            <>
              <CoverPicker workspaceId={workspaceId} onSelect={onChange} pageTitle={pageTitle}>
                <button type="button" className={btn} data-testid="cover-change">
                  {t('cover.change')}
                </button>
              </CoverPicker>
              {cover.type === 'file' && (
                <>
                  <span className="w-px bg-border" />
                  <button
                    type="button"
                    className={btn}
                    onClick={() => setDraftY(cover.positionY)}
                    data-testid="cover-reposition"
                  >
                    {t('cover.reposition')}
                  </button>
                  <span className="w-px bg-border" />
                  <a
                    href={`/api/files/${cover.fileId}?download=1`}
                    className={btn}
                    aria-label={t('cover.download')}
                    title={t('cover.download')}
                    data-testid="cover-download"
                  >
                    <Download className="size-3.5" />
                  </a>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
