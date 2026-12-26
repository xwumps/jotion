import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Selection, TextSelection } from '@tiptap/pm/state';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    quiz: {
      insertQuiz: () => ReturnType;
    };
  }
}

/** Textzeilen im Quiz. Eigene Knoten, damit Formeln, Suche und gemeinsames Tippen normal gehen. */
export const QUIZ_TEXT_NODES = ['quizQuestion', 'quizAnswer', 'quizExplanation'] as const;

const part = (name: (typeof QUIZ_TEXT_NODES)[number]) =>
  Node.create({
    name,
    content: 'inline*',
    defining: true,
    selectable: false,
    parseHTML() {
      return [{ tag: `div[data-type="${name}"]` }];
    },
    renderHTML({ HTMLAttributes }) {
      return ['div', mergeAttributes(HTMLAttributes, { 'data-type': name }), 0];
    },
  });

export const QuizQuestion = part('quizQuestion');
export const QuizExplanation = part('quizExplanation');
export const QuizAnswer = part('quizAnswer').extend({
  addAttributes() {
    return {
      correct: {
        default: false,
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-correct') === 'true',
        renderHTML: (a: Record<string, unknown>) => (a.correct ? { 'data-correct': 'true' } : {}),
      },
    };
  },
});

/** Antworten eines Quiz mit ihrer Stelle relativ zum Quiz-Knoten */
export function quizAnswers(quiz: PMNode): { node: PMNode; offset: number }[] {
  const out: { node: PMNode; offset: number }[] = [];
  quiz.forEach((node, offset) => {
    if (node.type.name === 'quizAnswer') out.push({ node, offset: offset + 1 });
  });
  return out;
}

/** Umgebung des Cursors, wenn er allein in einer Zeile des Quiz steht */
function cursorIn(editor: Editor) {
  const { $from, empty } = editor.state.selection;
  if (!empty || $from.depth < 2 || $from.node(-1).type.name !== 'quiz') return null;
  return { $from, name: $from.parent.type.name, quiz: $from.node(-1), index: $from.index(-1) };
}

function jump(editor: Editor, pos: number, bias: 1 | -1): true {
  const { state, view } = editor;
  view.dispatch(
    state.tr.setSelection(Selection.near(state.doc.resolve(pos), bias)).scrollIntoView(),
  );
  return true;
}

/**
 * Quiz: Frage, Antworten (eine oder mehrere richtig) und Erklärung. Was jemand antwortet, bleibt
 * im Browser und steht nie im Dokument.
 */
export const Quiz = Node.create({
  name: 'quiz',
  group: 'block',
  content: 'quizQuestion quizAnswer+ quizExplanation',
  isolating: true,
  defining: true,
  // Vor den allgemeinen Tasten für Enter und Rücktaste
  priority: 1000,
  parseHTML() {
    return [{ tag: 'div[data-type="quiz"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'quiz' }), 0];
  },
  addCommands() {
    return {
      insertQuiz:
        () =>
        ({ chain }) =>
          chain()
            .insertContent({
              type: 'quiz',
              content: [
                { type: 'quizQuestion' },
                { type: 'quizAnswer' },
                { type: 'quizAnswer' },
                { type: 'quizAnswer' },
                { type: 'quizExplanation' },
              ],
            })
            .command(({ tr }) => {
              const { $from } = tr.selection;
              for (let d = $from.depth; d > 0; d--)
                if ($from.node(d).type.name === 'quiz') {
                  tr.setSelection(TextSelection.create(tr.doc, $from.start(d) + 1));
                  break;
                }
              return true;
            })
            .run(),
    };
  },
  addKeyboardShortcuts() {
    return {
      // Frage → erste Antwort → neue Antwort; leere Antwort → Erklärung → Absatz dahinter
      Enter: ({ editor }) => {
        const c = cursorIn(editor);
        if (!c) return false;
        const { state, view } = editor;
        const { $from, quiz, index } = c;
        if (c.name === 'quizQuestion') return jump(editor, $from.after() + 1, 1);
        if (c.name === 'quizAnswer') {
          if ($from.parent.content.size) {
            view.dispatch(
              state.tr
                .split($from.pos, 1, [{ type: $from.parent.type, attrs: null }])
                .scrollIntoView(),
            );
            return true;
          }
          const isLast = index === quiz.childCount - 2;
          if (!isLast) return jump(editor, $from.after() + 1, 1);
          const tr = state.tr;
          if (quiz.childCount > 3) tr.delete($from.before(), $from.after());
          const at = tr.mapping.map($from.after()) + 1;
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at)).scrollIntoView());
          return true;
        }
        const end = $from.after(-1);
        const tr = state.tr.insert(end, state.schema.nodes.paragraph!.create());
        view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
        return true;
      },
      // Die Zeilen haben feste Rollen: am Anfang nicht mit der Zeile davor verschmelzen
      Backspace: ({ editor }) => {
        const c = cursorIn(editor);
        if (!c || c.$from.parentOffset !== 0) return false;
        const { state, view } = editor;
        const { $from, quiz, index } = c;
        if (c.name === 'quizQuestion') {
          if (quiz.textContent || quiz.child(0).content.size) return true;
          const pos = $from.before(-1);
          const tr = state.tr.replaceWith(
            pos,
            pos + quiz.nodeSize,
            state.schema.nodes.paragraph!.create(),
          );
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)));
          return true;
        }
        const removable = c.name === 'quizAnswer' && !$from.parent.content.size;
        if (removable && quiz.childCount > 3) {
          const tr = state.tr.delete($from.before(), $from.after());
          view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve($from.before() - 1), -1)));
          return true;
        }
        // Antwort mit Text an eine vorherige Antwort hängen darf der Editor selbst
        if (c.name === 'quizAnswer' && index > 1) return false;
        return jump(editor, $from.before() - 1, -1);
      },
      Delete: ({ editor }) => {
        const c = cursorIn(editor);
        if (!c || c.$from.parentOffset !== c.$from.parent.content.size) return false;
        const next = c.quiz.maybeChild(c.index + 1);
        return next?.type !== c.$from.parent.type;
      },
    };
  },
});
