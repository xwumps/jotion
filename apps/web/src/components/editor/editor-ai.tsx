'use client';

import type { Editor } from '@tiptap/react';
import { AI_LANGUAGES, type AiWriteInput, type AiWriteTask } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ArrowUp,
  Baby,
  Languages,
  ListCollapse,
  ListPlus,
  SpellCheck,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { useAiTarget, useAiWrite } from '@/lib/assistant';
import { isTouchDevice } from '@/lib/touch';
import { AiTargetHint } from '../assistant/ai-target';
import { AiResult } from '../assistant/ai-result';
import { Dialog, DialogContent } from '../ui/dialog';
import { inputClass } from '../ui/field';
import { Select } from '../ui/select';
import { applyAi, type AiSpot } from './ai-spot';

const TASKS: [AiWriteTask, LucideIcon][] = [
  ['improve', WandSparkles],
  ['spelling', SpellCheck],
  ['shorten', ListCollapse],
  ['expand', ListPlus],
  ['simplify', Baby],
];
type Language = (typeof AI_LANGUAGES)[number];
const chip =
  'flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] hover:bg-hover touch:h-10';

/** KI im Editor: markierten Text überarbeiten oder etwas schreiben lassen, immer mit Vorschau */
export function EditorAi({
  editor,
  spot,
  onClose,
}: {
  editor: Editor;
  spot: AiSpot;
  onClose: () => void;
}) {
  const t = useTranslations('assistant.editor');
  const target = useAiTarget();
  const locale = useLocale();
  const ai = useAiWrite();
  const [instruction, setInstruction] = useState('');
  const [language, setLanguage] = useState<Language>(locale === 'en' ? 'de' : 'en');
  const [last, setLast] = useState<AiWriteInput | null>(null);
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const edit = spot.mode === 'edit';

  const run = (input: Omit<AiWriteInput, 'text'>) => {
    const full = { ...input, text: spot.text };
    setLast(full);
    void ai.run(full);
  };
  const apply = (how: 'replace' | 'below') => {
    if (applyAi(editor, spot, ai.text, how)) onClose();
    else toast.error(t(how === 'replace' ? 'changed' : 'gone'));
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(edit ? 'editTitle' : 'writeTitle')}
        className="top-[8vh] flex max-h-[84dvh] max-w-[600px] flex-col overflow-y-auto"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!editor.isDestroyed) editor.commands.focus(undefined, { scrollIntoView: false });
        }}
        data-testid="editor-ai"
      >
        {!last ? (
          <div className="flex flex-col gap-4">
            {edit && (
              <blockquote className="line-clamp-3 border-l-2 border-border pl-3 text-[13px] text-fg-muted">
                {spot.text}
              </blockquote>
            )}
            <form
              method="post"
              onSubmit={(e) => {
                e.preventDefault();
                if (instruction.trim())
                  run({ task: edit ? 'custom' : 'write', instruction: instruction.trim() });
              }}
              className="flex gap-2"
            >
              <input
                // Auf dem Handy springt die Tastatur nur auf, wenn man ohnehin tippen muss
                autoFocus={!edit || !isTouchDevice()}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                maxLength={4000}
                placeholder={t(edit ? 'customPlaceholder' : 'writePlaceholder')}
                aria-label={t(edit ? 'customPlaceholder' : 'writePlaceholder')}
                className={cn(inputClass, 'touch:h-11 touch:text-[16px]')}
                data-testid="editor-ai-instruction"
              />
              <button
                type="submit"
                disabled={!instruction.trim()}
                aria-label={t('run')}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white hover:bg-accent-hover disabled:opacity-40 touch:size-11"
                data-testid="editor-ai-run"
              >
                <ArrowUp className="size-4" aria-hidden />
              </button>
            </form>
            {edit && (
              <div className="flex flex-wrap gap-1.5">
                {TASKS.map(([task, Icon]) => (
                  <button
                    key={task}
                    type="button"
                    onClick={() => run({ task })}
                    className={chip}
                    data-testid={`editor-ai-${task}`}
                  >
                    <Icon className="size-4 text-[var(--c-purple)]" aria-hidden />
                    {t(`tasks.${task}`)}
                  </button>
                ))}
                <span className={cn(chip, 'gap-0 p-0 hover:bg-transparent')}>
                  <button
                    type="button"
                    onClick={() => run({ task: 'translate', language })}
                    className="flex h-full items-center gap-1.5 rounded-l-full pl-3 pr-2 hover:bg-hover"
                    data-testid="editor-ai-translate"
                  >
                    <Languages className="size-4 text-[var(--c-purple)]" aria-hidden />
                    {t('tasks.translate')}
                  </button>
                  <Select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as Language)}
                    aria-label={t('language')}
                    className="h-full rounded-r-full border-l border-border pl-2 pr-3 hover:bg-hover"
                    data-testid="editor-ai-language"
                  >
                    {AI_LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {names.of(l)}
                      </option>
                    ))}
                  </Select>
                </span>
              </div>
            )}
          </div>
        ) : (
          <AiResult
            ai={ai}
            onRetry={() => void ai.run(last)}
            onBack={() => (ai.reset(), setLast(null))}
          >
            {edit && spot.replaceable && (
              <button
                type="button"
                onClick={() => apply('replace')}
                className="jt-ai-primary"
                data-testid="editor-ai-replace"
              >
                {t('replace')}
              </button>
            )}
            <button
              type="button"
              onClick={() => apply('below')}
              className={edit && spot.replaceable ? 'jt-ai-secondary' : 'jt-ai-primary'}
              data-testid="editor-ai-below"
            >
              {t(edit ? 'below' : 'insert')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="jt-ai-secondary"
              data-testid="editor-ai-discard"
            >
              {t('discard')}
            </button>
          </AiResult>
        )}
        {last && edit && !spot.replaceable && (
          <p className="mt-3 text-[12px] text-fg-subtle">{t('notReplaceable')}</p>
        )}
        {target && <AiTargetHint target={target} className="mt-4" />}
      </DialogContent>
    </Dialog>
  );
}
