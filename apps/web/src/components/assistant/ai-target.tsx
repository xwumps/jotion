'use client';

import type { AiTargetDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { aiTargetName } from '@/lib/assistant';

/** Sagt überall, wo KI läuft, wer die Daten bekommt */
export function AiTargetHint({ target, className }: { target: AiTargetDto; className?: string }) {
  const t = useTranslations('assistant');
  return (
    <p
      className={cn('flex min-w-0 items-center gap-1.5 text-[12px] text-fg-subtle', className)}
      data-testid="ai-target"
    >
      <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">
        {t('sentTo', { name: aiTargetName(target), model: target.model })}
      </span>
    </p>
  );
}
