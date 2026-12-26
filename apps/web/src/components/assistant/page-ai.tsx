'use client';

import type { AddCardsDto, AiChatDto, PageDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { useAiTarget, useAiWrite } from '@/lib/assistant';
import { insertAtTop } from '@/lib/editor-registry';
import { invalidateTree } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { toolHref } from '@/lib/tools';
import { aiBlocks } from '../editor/ai-spot';
import { Dialog, DialogContent } from '../ui/dialog';
import { AiResult } from './ai-result';
import { AiTargetHint } from './ai-target';

export type PageAiKind = 'summary' | 'cards';

/** Neuer Chat, der zu dieser Seite abfragt; gesendet wird erst dort auf Knopfdruck */
export function useQuiz(page: PageDto): () => Promise<void> {
  const router = useRouter();
  return async () => {
    try {
      const chat = await apiPost<AiChatDto>('/assistant/chats', {
        workspaceId: page.workspaceId,
        mode: 'quiz',
        pageId: page.id,
      });
      router.push(`${toolHref(page.workspaceId, 'assistant')}?chat=${chat.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
}

/** Zusammenfassen oder Karteikarten aus einer Seite, beides erst als Vorschau */
export function PageAiDialog({
  page,
  kind,
  canInsert,
  onClose,
}: {
  page: PageDto;
  kind: PageAiKind;
  /** Darf auf diese Seite schreiben */
  canInsert: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('assistant.page');
  const target = useAiTarget();
  const ai = useAiWrite();
  const { run } = ai;
  const start = () =>
    void run({ task: kind === 'summary' ? 'summarize' : 'cards', pageId: page.id });
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run({ task: kind === 'summary' ? 'summarize' : 'cards', pageId: page.id });
  }, [run, kind, page.id]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(kind === 'summary' ? 'summaryTitle' : 'cardsTitle')}
        className="top-[8vh] flex max-h-[84dvh] max-w-[640px] flex-col overflow-y-auto"
        data-testid={`page-ai-${kind}`}
      >
        {kind === 'summary' ? (
          <Summary ai={ai} page={page} canInsert={canInsert} onRetry={start} onClose={onClose} />
        ) : (
          <Cards ai={ai} page={page} canInsert={canInsert} onRetry={start} onClose={onClose} />
        )}
        {target && <AiTargetHint target={target} className="mt-4" />}
      </DialogContent>
    </Dialog>
  );
}

interface Props {
  ai: ReturnType<typeof useAiWrite>;
  page: PageDto;
  canInsert: boolean;
  onRetry: () => void;
  onClose: () => void;
}

function Summary({ ai, page, canInsert, onRetry, onClose }: Props) {
  const t = useTranslations('assistant.page');
  const insert = () => {
    const content = aiBlocks(ai.text);
    const callout = { type: 'callout', attrs: { icon: '✨' }, content };
    if (insertAtTop(page.id, [callout])) {
      toast.success(t('inserted'));
      onClose();
    } else toast.error(t('notOpen'));
  };
  const copy = async () => {
    await navigator.clipboard.writeText(ai.text.trim());
    toast.success(t('copied'));
  };
  return (
    <AiResult ai={ai} onRetry={onRetry}>
      {canInsert && (
        <button
          type="button"
          onClick={insert}
          className="jt-ai-primary"
          data-testid="page-ai-insert"
        >
          {t('insertTop')}
        </button>
      )}
      <button
        type="button"
        onClick={() => void copy()}
        className={canInsert ? 'jt-ai-secondary' : 'jt-ai-primary'}
      >
        {t('copy')}
      </button>
    </AiResult>
  );
}

interface Card {
  front: string;
  back: string;
}
/** Zeilen "Frage :: Antwort"; alles andere (Einleitung, unfertige letzte Zeile) zählt nicht */
const parseCards = (text: string): Card[] =>
  text.split('\n').flatMap((line) => {
    const i = line.indexOf('::');
    const front = line
      .slice(0, Math.max(0, i))
      .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
      .trim();
    const back = i < 0 ? '' : line.slice(i + 2).trim();
    return front && back ? [{ front, back }] : [];
  });

function Cards({ ai, page, canInsert, onRetry, onClose }: Props) {
  const t = useTranslations('assistant.page');
  const qc = useQueryClient();
  const router = useRouter();
  const [edited, setEdited] = useState<Card[] | null>(null);
  const [busy, setBusy] = useState(false);
  const cards = edited ?? parseCards(ai.text);
  const ready = cards.filter((c) => c.front.trim() && c.back.trim());
  const change = (i: number, patch: Partial<Card> | null) =>
    setEdited(cards.flatMap((c, n) => (n !== i ? [c] : patch ? [{ ...c, ...patch }] : [])));

  const save = async (here: boolean) => {
    setBusy(true);
    try {
      const deck = here
        ? page.id
        : (
            await apiPost<PageDto>(`/workspaces/${page.workspaceId}/pages`, {
              title: t('deckTitle', { title: page.title || t('untitled') }),
              scope: 'PRIVATE',
            })
          ).id;
      const res = await apiPost<AddCardsDto>(`/pages/${deck}/cards`, {
        // Kurze Zeilen; Zeilenumbrüche kann die Antwort nicht enthalten
        cards: ready.map((c) => ({ front: c.front.trim(), back: c.back.trim() })),
        lines: true,
      });
      if (!here || !page.settings.deck)
        await apiPatch(`/pages/${deck}`, { settings: { deck: true } });
      void qc.invalidateQueries({ queryKey: qk.cards(page.workspaceId) });
      void qc.invalidateQueries({ queryKey: qk.page(deck) });
      if (!here) invalidateTree(qc, page.workspaceId);
      toast.success(t('cardsAdded', { count: res.added }), {
        action: {
          label: t('learn'),
          onClick: () => router.push(`${toolHref(page.workspaceId, 'cards')}/learn?deck=${deck}`),
        },
      });
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };

  const field =
    'w-full rounded-md bg-transparent px-2 py-1.5 text-[14px] outline-none hover:bg-hover focus:bg-hover touch:text-[16px]';
  const none = !ai.running && !!ai.text && !cards.length;
  return (
    <AiResult
      ai={ai}
      onRetry={() => {
        setEdited(null);
        onRetry();
      }}
      preview={
        none ? (
          <p className="text-[14px] text-fg-muted">{t('noCards')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="page-ai-cards">
            {cards.map((c, i) => (
              <li key={i} className="flex items-start gap-1 py-1.5">
                <div className="grid min-w-0 flex-1 gap-x-2 sm:grid-cols-2">
                  {(['front', 'back'] as const).map((side) => (
                    <input
                      key={side}
                      value={c[side]}
                      readOnly={ai.running}
                      maxLength={5000}
                      onChange={(e) => change(i, { [side]: e.target.value })}
                      aria-label={t(side)}
                      className={cn(field, side === 'front' ? 'font-medium' : 'text-fg-muted')}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  disabled={ai.running}
                  onClick={() => change(i, null)}
                  aria-label={t('removeCard')}
                  className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-md text-fg-subtle hover:bg-hover disabled:opacity-0 touch:size-10"
                  data-testid="page-ai-card-remove"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )
      }
    >
      {ready.length > 0 && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(false)}
            className="jt-ai-primary"
            data-testid="page-ai-cards-new"
          >
            {t('newDeck', { count: ready.length })}
          </button>
          {canInsert && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(true)}
              className="jt-ai-secondary"
              data-testid="page-ai-cards-here"
            >
              {t('intoPage')}
            </button>
          )}
        </>
      )}
    </AiResult>
  );
}
