'use client';

import { ArrowLeft, RefreshCw, Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { AiWriteState } from '@/lib/assistant';
import { AiDots, ErrorBox } from './ai-bits';
import { AiText } from './ai-text';

/** Vorschau einer KI-Antwort; die Knöpfe zum Übernehmen erscheinen, wenn sie fertig ist */
export function AiResult({
  ai,
  onRetry,
  onBack,
  preview,
  children,
}: {
  ai: AiWriteState & { stop: () => void };
  onRetry: () => void;
  onBack?: () => void;
  /** Eigene Darstellung statt formatiertem Text */
  preview?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('assistant');
  return (
    <div className="flex min-h-0 flex-col gap-3">
      {ai.text && (
        <div
          className="max-h-[46dvh] overflow-y-auto rounded-xl border border-border px-3.5 py-3"
          aria-busy={ai.running}
          data-testid="ai-preview"
        >
          {preview ?? <AiText text={ai.text} testId="ai-preview-text" />}
        </div>
      )}
      {ai.note && <p className="text-[13px] text-fg-subtle">{t(`notes.${ai.note}`)}</p>}
      {ai.error && <ErrorBox>{ai.error}</ErrorBox>}
      {ai.running ? (
        <div className="flex h-9 items-center justify-between" role="status">
          <span className="flex items-center gap-2 text-[13px] text-fg-muted">
            {t('thinking')} <AiDots />
          </span>
          <button
            type="button"
            onClick={ai.stop}
            className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-fg-muted hover:bg-hover touch:h-10"
            data-testid="ai-write-stop"
          >
            <Square className="size-3 fill-current" aria-hidden />
            {t('stop')}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {ai.text.trim() && children}
          <span className="ml-auto flex gap-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-fg-muted hover:bg-hover touch:h-11"
                data-testid="ai-write-back"
              >
                <ArrowLeft className="size-3.5" aria-hidden />
                {t('back')}
              </button>
            )}
            <button
              type="button"
              onClick={onRetry}
              className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-fg-muted hover:bg-hover touch:h-11"
              data-testid="ai-write-retry"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              {t('again')}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
