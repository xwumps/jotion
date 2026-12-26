'use client';

import { Quiz, QuizAnswer, quizAnswers, QuizExplanation, QuizQuestion } from '@jotion/editor';
import { cn } from '@jotion/ui';
import { TextSelection } from '@tiptap/pm/state';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditorState,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import { Check, CircleHelp, Plus, RotateCcw, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { Segmented, stopWidgetEvents, useEditable } from './shared';

/** Stand eines Quiz in diesem Tab. Antworten sind persönlich und stehen nie im Dokument. */
interface QuizState {
  mode: 'edit' | 'answer';
  picked: readonly string[];
  checked: boolean;
}
const states = new Map<string, QuizState>();
const listeners = new Set<() => void>();
const START: QuizState = { mode: 'edit', picked: [], checked: false };
function setState(id: string, patch: Partial<QuizState>) {
  states.set(id, { ...(states.get(id) ?? START), ...patch });
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Stand für die Ansicht; wer nicht bearbeiten darf, beantwortet immer */
function useQuizState(id: string, editor: Editor): QuizState {
  const editable = useEditable(editor);
  const state = useSyncExternalStore(
    subscribe,
    () => states.get(id) ?? START,
    () => START,
  );
  return editable ? state : { ...state, mode: 'answer' };
}

function QuizView({ node, editor, getPos }: NodeViewProps) {
  const t = useTranslations('widgets.quiz');
  const id = String(node.attrs.id ?? '');
  const editable = useEditable(editor);
  const state = useQuizState(id, editor);
  const answers = quizAnswers(node).map((a) => a.node);
  const right = answers.filter((a) => a.attrs.correct);
  const complete = node.child(0).content.size > 0 && right.length > 0;

  // Fertige Quizze öffnen zum Beantworten, angefangene zum Bearbeiten
  useLayoutEffect(() => {
    if (id && !states.has(id)) setState(id, { mode: complete ? 'answer' : 'edit' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const answering = state.mode === 'answer';
  const passed =
    state.checked && answers.every((a) => a.attrs.correct === state.picked.includes(a.attrs.id));
  const addAnswer = () => {
    const pos = getPos();
    if (pos === undefined) return;
    const at = pos + node.nodeSize - 1 - node.lastChild!.nodeSize;
    const tr = editor.state.tr.insert(at, editor.schema.nodes.quizAnswer!.create());
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)));
    editor.view.focus();
  };
  const button =
    'flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors touch:h-10';

  return (
    <NodeViewWrapper
      className="jt-quiz"
      data-type="quiz"
      data-id={node.attrs.id}
      data-mode={state.mode}
      data-result={state.checked ? (passed ? 'right' : 'wrong') : undefined}
      data-testid="quiz"
    >
      <div className="jt-quiz-head" contentEditable={false} data-widget-ui>
        <CircleHelp className="size-4 text-accent" />
        <span className="font-medium">{t('label')}</span>
        {right.length > 1 && <span className="truncate text-fg-subtle">{t('multiple')}</span>}
        {editable && (
          <div className="ml-auto">
            <Segmented
              label={t('mode')}
              value={state.mode}
              options={[
                ['edit', t('edit')],
                ['answer', t('answer')],
              ]}
              onChange={(mode) => setState(id, { mode, picked: [], checked: false })}
              testId="quiz-mode"
            />
          </div>
        )}
      </div>
      <NodeViewContent
        className="jt-quiz-content"
        contentEditable={answering ? false : undefined}
        data-widget-ui={answering ? '' : undefined}
      />
      <div className="jt-quiz-foot" contentEditable={false} data-widget-ui>
        {!answering ? (
          <>
            <button
              type="button"
              onClick={addAnswer}
              className={cn(button, '-ml-2 px-2 text-fg-muted hover:bg-hover')}
              data-testid="quiz-add-answer"
            >
              <Plus className="size-4" />
              {t('addAnswer')}
            </button>
            {!right.length && <span className="text-[12px] text-fg-subtle">{t('markHint')}</span>}
          </>
        ) : !right.length ? (
          <span className="text-[13px] text-fg-subtle">{t('noSolution')}</span>
        ) : state.checked ? (
          <>
            <span className="jt-quiz-result" role="status" data-testid="quiz-result">
              {passed ? <Check className="size-4" /> : <X className="size-4" />}
              {passed ? t('right') : t('wrong')}
            </span>
            <button
              type="button"
              onClick={() => setState(id, { picked: [], checked: false })}
              className={cn(button, 'ml-auto text-fg-muted hover:bg-hover')}
              data-testid="quiz-again"
            >
              <RotateCcw className="size-3.5" />
              {t('again')}
            </button>
          </>
        ) : right.length > 1 ? (
          <button
            type="button"
            disabled={!state.picked.length}
            onClick={() => setState(id, { checked: true })}
            className={cn(button, 'bg-accent text-white hover:bg-accent-hover disabled:opacity-40')}
            data-testid="quiz-check"
          >
            {t('check')}
          </button>
        ) : (
          <span className="text-[13px] text-fg-subtle">{t('pickOne')}</span>
        )}
      </div>
    </NodeViewWrapper>
  );
}

/** Frage, Antwort oder Erklärung: Text aus dem Dokument, dazu Zustand und Knopf der Antwort */
function QuizPartView({ node, editor, getPos, updateAttributes }: NodeViewProps) {
  const t = useTranslations('widgets.quiz');
  const type = node.type.name as 'quizQuestion' | 'quizAnswer' | 'quizExplanation';
  // Der Zustand hängt am Quiz darüber; dessen ID kommt beim Einfügen erst kurz danach
  const quiz = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const pos = getPos();
      const parent = pos === undefined ? null : e.state.doc.resolve(pos).parent;
      if (parent?.type.name !== 'quiz') return { id: '', right: 0 };
      return {
        id: String(parent.attrs.id ?? ''),
        right: quizAnswers(parent).filter((a) => a.node.attrs.correct).length,
      };
    },
  });
  const state = useQuizState(quiz.id, editor);
  const answering = state.mode === 'answer';
  const answerId = String(node.attrs.id ?? '');
  const correct = Boolean(node.attrs.correct);
  const picked = state.picked.includes(answerId);
  const empty = node.content.size === 0;
  const common = { 'data-type': type, 'data-id': node.attrs.id, 'data-testid': type };
  const content = (
    <NodeViewContent
      className="jt-quiz-text"
      data-hint={empty && !answering ? t(`placeholder.${type}`) : undefined}
    />
  );

  if (type !== 'quizAnswer') {
    const hidden = type === 'quizExplanation' && answering && (!state.checked || empty);
    return (
      <NodeViewWrapper {...common} className="jt-quiz-part" hidden={hidden}>
        {content}
      </NodeViewWrapper>
    );
  }

  const single = quiz.right <= 1;
  const pick = () => {
    if (state.checked) return;
    if (single) setState(quiz.id, { picked: [answerId], checked: quiz.right === 1 });
    else
      setState(quiz.id, {
        picked: picked ? state.picked.filter((x) => x !== answerId) : [...state.picked, answerId],
      });
  };
  const result = !answering || !state.checked ? null : correct ? 'right' : picked ? 'wrong' : null;
  const marked = answering ? picked || result === 'right' : correct;
  return (
    <NodeViewWrapper
      {...common}
      className="jt-quiz-part jt-quiz-answer"
      data-marked={marked || undefined}
      data-picked={(answering && picked) || undefined}
      data-result={result ?? undefined}
      {...(answering
        ? {
            role: single ? 'radio' : 'checkbox',
            'aria-checked': picked,
            tabIndex: state.checked ? -1 : 0,
            onClick: pick,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              pick();
            },
          }
        : {})}
    >
      <button
        type="button"
        contentEditable={false}
        tabIndex={-1}
        disabled={answering}
        aria-pressed={answering ? undefined : correct}
        aria-label={answering ? undefined : t('toggleCorrect')}
        title={answering ? undefined : t('toggleCorrect')}
        aria-hidden={answering || undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => !answering && updateAttributes({ correct: !correct })}
        className="jt-quiz-badge"
        data-widget-ui
        data-testid="quiz-correct"
      >
        {result === 'wrong' ? (
          <X className="size-4" />
        ) : result === 'right' || (!answering && correct) ? (
          <Check className="size-4" />
        ) : (
          <span />
        )}
      </button>
      {content}
    </NodeViewWrapper>
  );
}

const partView = () => ReactNodeViewRenderer(QuizPartView, { stopEvent: stopWidgetEvents });

export const quizNodes = [
  Quiz.extend({
    addNodeView: () => ReactNodeViewRenderer(QuizView, { stopEvent: stopWidgetEvents }),
  }),
  QuizQuestion.extend({ addNodeView: partView }),
  QuizAnswer.extend({ addNodeView: partView }),
  QuizExplanation.extend({ addNodeView: partView }),
];
