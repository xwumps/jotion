'use client';

import { collectNeeds, departmentOf, formatParts } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, ShoppingBasket } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { recipesHref } from '@/lib/recipes';
import { Dialog, DialogContent } from '../../ui/dialog';
import { primaryButton } from './recipes-shell';
import { useShoppingActions } from './use-recipes';

export interface ShoppingSource {
  id: string;
  ingredients: string[];
  /** Gewünschte durch angegebene Portionen */
  factor: number;
}

/** Zutaten zusammengerechnet; was schon im Haus ist, wird vor dem Übernehmen abgewählt */
export function ToShoppingDialog({
  ws,
  sources,
  onClose,
}: {
  ws: string;
  sources: ShoppingSource[];
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const router = useRouter();
  const { add } = useShoppingActions(ws);
  const needs = useMemo(() => collectNeeds(sources), [sources]);
  // Salz, Öl und Gewürze hat man meistens
  const [off, setOff] = useState(
    () => new Set(needs.filter((n) => departmentOf(n.name) === 'spices').map((n) => n.key)),
  );
  const chosen = needs.filter((n) => !off.has(n.key));
  const save = () =>
    add.mutate(
      {
        items: chosen.map((n) => ({
          name: n.name.slice(0, 200),
          parts: n.parts.filter((p) => p.amount > 0).slice(0, 6),
          recipeIds: n.recipeIds,
        })),
      },
      {
        onSuccess: () => {
          toast.success(t('addedToList', { count: chosen.length }), {
            action: {
              label: t('tabs.shopping'),
              onClick: () => router.push(recipesHref(ws, 'shopping')),
            },
          });
          onClose();
        },
      },
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('toShopping')}
        description={t('toShoppingHint')}
        className="top-[6dvh] flex max-h-[88dvh] max-w-[460px] flex-col"
        data-testid="to-shopping"
      >
        <ul className="-mx-2 max-h-[calc(88dvh-190px)] overflow-y-auto">
          {needs.map((n) => {
            const on = !off.has(n.key);
            return (
              <li key={n.key}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() =>
                    setOff((old) => {
                      const next = new Set(old);
                      if (on) next.add(n.key);
                      else next.delete(n.key);
                      return next;
                    })
                  }
                  className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[15px] hover:bg-hover touch:min-h-12"
                  data-testid="need"
                  data-name={n.name}
                >
                  <CheckCircle on={on} />
                  <span className={cn('min-w-0 flex-1', !on && 'text-fg-subtle')}>{n.name}</span>
                  <span className="shrink-0 text-[14px] tabular-nums text-fg-muted">
                    {formatParts(n.parts, locale)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className={cn(primaryButton, 'mt-4 w-full')}
          disabled={!chosen.length || add.isPending}
          onClick={save}
          data-testid="to-shopping-save"
        >
          <ShoppingBasket />
          {t('toShoppingSave', { count: chosen.length })}
        </button>
      </DialogContent>
    </Dialog>
  );
}

export function CheckCircle({ on, large }: { on: boolean; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border-2 transition-colors',
        large ? 'size-6' : 'size-5',
        on ? 'border-[var(--c-orange)] bg-[var(--c-orange)] text-white' : 'border-fg-subtle/50',
      )}
    >
      {on && <Check className={large ? 'size-4' : 'size-3.5'} strokeWidth={3} />}
    </span>
  );
}
