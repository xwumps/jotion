'use client';

import type { FeedbackKind } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation } from '@tanstack/react-query';
import { Bug, Lightbulb } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiPost, errorMessage } from '@/lib/api-client';
import { DialogContent, Dialog } from '../ui/dialog';
import { FormError } from '../ui/field';

/** 1.2: Vorschlag oder Problem an die Admins dieser Jotion-Instanz senden. */
export function FeedbackDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('feedback');
  const [kind, setKind] = useState<FeedbackKind>('SUGGESTION');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      apiPost('/feedback', {
        kind,
        text,
        // Nur der Pfad, ohne Host und Query
        path: window.location.pathname.slice(0, 300),
      }),
    onSuccess: () => {
      toast.success(t('thanks'));
      setText('');
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const kinds: { id: FeedbackKind; icon: typeof Bug; label: string }[] = [
    { id: 'SUGGESTION', icon: Lightbulb, label: t('suggestion') },
    { id: 'PROBLEM', icon: Bug, label: t('problem') },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('title')} description={t('intro')} data-testid="feedback-dialog">
        <form
          method="post"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            send.mutate();
          }}
        >
          <div role="radiogroup" aria-label={t('kind')} className="grid grid-cols-2 gap-2">
            {kinds.map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={kind === k.id}
                onClick={() => setKind(k.id)}
                className={cn(
                  'flex h-10 items-center justify-center gap-2 rounded-md border text-[14px]',
                  kind === k.id
                    ? 'border-accent bg-accent/10 font-medium text-fg'
                    : 'border-border text-fg-muted hover:bg-hover',
                )}
                data-testid={`feedback-kind-${k.id}`}
              >
                <k.icon className="size-4" />
                {k.label}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="sr-only">{t('text')}</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                kind === 'PROBLEM' ? t('problemPlaceholder') : t('suggestionPlaceholder')
              }
              rows={6}
              maxLength={4000}
              required
              autoFocus
              className="w-full resize-y rounded-md border border-border bg-bg px-3 py-2 text-[14px] outline-none focus:border-accent"
              data-testid="feedback-text"
            />
          </label>
          <p className="text-[12px] text-fg-subtle">{t('privacy')}</p>
          <FormError>{error}</FormError>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={send.isPending || text.trim().length < 3}
              className="h-8 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              data-testid="feedback-submit"
            >
              {t('send')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
