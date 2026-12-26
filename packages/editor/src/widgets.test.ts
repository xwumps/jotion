// @vitest-environment happy-dom
import { Editor, generateHTML, generateJSON, getSchema } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DOC_FRAGMENT } from './constants';
import { jotionExtensions } from './extensions';
import { markdownToPm, pmBlocksToMarkdown, pmToHtml, pmToMarkdown } from './markdown';
import { docToMarkdown, replaceMarkdown } from './markdown-edit';
import {
  activateTab,
  activeTabIndex,
  addTab,
  moveTab,
  removeTab,
  renameTab,
  revealInTabs,
} from './nodes/tabs';
import { countdown, countTasks } from './nodes/widgets';
import { appendPmContent, docToJson, projectDoc, type PmNode } from './projection';

const extensions = jotionExtensions();
const schema = getSchema(extensions);
const t = (text: string): PmNode => ({ type: 'text', text });
const p = (text: string): PmNode => ({ type: 'paragraph', content: [t(text)] });
const tab = (title: string, ...content: PmNode[]): PmNode => ({
  type: 'tab',
  attrs: { title },
  content,
});
const quiz: PmNode = {
  type: 'quiz',
  content: [
    { type: 'quizQuestion', content: [t('Wie viel ist 2 * 3?')] },
    { type: 'quizAnswer', attrs: { correct: false }, content: [t('5')] },
    { type: 'quizAnswer', attrs: { correct: true }, content: [t('6')] },
    { type: 'quizExplanation', content: [t('Zwei mal drei.'), { type: 'hardBreak' }, t('Klar.')] },
  ],
};
const blocks: PmNode[] = [
  {
    type: 'tabs',
    content: [
      tab('Montag', p('Mathe'), {
        type: 'codeBlock',
        attrs: { language: 'html' },
        content: [t('<!-- /tabs -->\n<!-- tab -->')],
      }),
      tab('Diens*tag', p('Sport'), { type: 'tabs', content: [tab('innen', p('tief'))] }),
      tab('', { type: 'heading', attrs: { level: 3 }, content: [t('Ohne Namen')] }, p('leer')),
    ],
  },
  {
    type: 'countdown',
    attrs: { title: 'Sommer: Ferien', date: '2027-07-01', time: '08:30', color: 'blue' },
  },
  { type: 'countdown', attrs: { title: '', date: null, time: null, color: 'default' } },
  {
    type: 'progress',
    attrs: { title: 'Referat', value: 40, mode: 'manual', shape: 'ring', color: 'green' },
  },
  {
    type: 'progress',
    attrs: { title: '', value: 0, mode: 'tasks', shape: 'bar', color: 'default' },
  },
  quiz,
  p('danach'),
];
/** Ohne Attribute mit Vorgabewert, damit Import und Original vergleichbar sind */
const norm = (nodes: PmNode[]) => {
  const node = PMNode.fromJSON(schema, { type: 'doc', content: nodes });
  node.check();
  return node.toJSON() as unknown;
};

describe('Markdown und HTML', () => {
  it('kommt nach Export und Import unverändert zurück', () => {
    const md = pmBlocksToMarkdown(blocks);
    expect(norm(markdownToPm(md).content)).toEqual(norm(blocks));
    expect(pmBlocksToMarkdown(markdownToPm(md).content)).toBe(md);
  });

  it('ist auch ohne Jotion lesbar', () => {
    const md = pmToMarkdown('Seite', [
      ...blocks,
      {
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { checked: true }, content: [p('a')] },
          { type: 'taskItem', attrs: { checked: false }, content: [p('b')] },
        ],
      },
    ]);
    expect(md).toContain('### Montag\n\nMathe');
    expect(md).toContain('**Sommer: Ferien**: 2027-07-01 08:30');
    expect(md).toContain('**Referat**: 40 %');
    expect(md).toContain('1 von 2 To-dos');
    expect(md).toContain('- [ ] 5\n- [x] 6');
  });

  it('lässt unvollständige und fremde Kommentare in Ruhe', () => {
    expect(markdownToPm('<!-- tabs -->\n### A\n\nText').content.map((n) => n.type)).not.toContain(
      'tabs',
    );
    expect(markdownToPm('<!-- quiz -->\n<!-- /quiz -->').content[0]!.content).toHaveLength(3);
    norm(markdownToPm('<!-- tabs -->\n<!-- /tabs -->').content);
  });

  it('HTML-Export: Überschrift je Reiter, Lösung zugeklappt, kein Einschleusen', () => {
    const html = pmToHtml('Seite', [...blocks, { type: 'tabs', content: [tab('<b>x', p('y'))] }]);
    expect(html).toContain('<h3>Montag</h3><p>Mathe</p>');
    expect(html).toContain('<progress value="40" max="100">');
    expect(html).toContain('<details><summary>Lösung</summary><ul><li>6</li></ul>');
    expect(html).toContain('<h3>&lt;b&gt;x</h3>');
  });

  it('Zwischenablage: HTML des Editors ergibt dieselben Blöcke', () => {
    const doc = norm(blocks) as PmNode;
    expect(norm(generateJSON(generateHTML(doc, extensions), extensions).content)).toEqual(doc);
  });

  it('prüft Attribute aus fremdem HTML', () => {
    const json = generateJSON(
      '<div data-type="countdown" data-date="2027-02-30" data-time="25:00" data-color="x"></div>' +
        '<div data-type="progress" data-value="900" data-mode="x"></div>',
      extensions,
    );
    expect(json.content[0].attrs).toMatchObject({ date: null, time: null, color: 'default' });
    expect(json.content[1].attrs).toMatchObject({ value: 100, mode: 'manual' });
  });
});

describe('Yjs und Suche', () => {
  let n = 0;
  const make = () => {
    const doc = new Y.Doc();
    appendPmContent(doc, blocks, () => `b${++n}`);
    return doc;
  };

  it('Yjs-Roundtrip ohne Verlust', () => {
    const json = norm(blocks);
    const back = yDocToProsemirrorJSON(
      prosemirrorJSONToYDoc(schema, json, DOC_FRAGMENT),
      DOC_FRAGMENT,
    );
    expect(norm(back.content as PmNode[])).toEqual(json);
  });

  it('Projektion findet Titel, Fragen, Antworten und Erklärung', () => {
    const { text, blocks: list } = projectDoc(make());
    for (const s of ['Montag', 'Mathe', 'Sommer: Ferien', 'Referat', 'Wie viel ist', 'Zwei mal'])
      expect(text).toContain(s);
    const question = list.find((b) => b.type === 'quizQuestion')!;
    expect(list.find((b) => b.id === question.parentId)!.type).toBe('quiz');
  });

  it('gezieltes Ersetzen im Markdown ändert nur den Reiter und behält die IDs', () => {
    const doc = make();
    const before = projectDoc(doc).blocks.map((b) => b.id);
    const o = { newId: () => `b${++n}`, parse: (md: string) => markdownToPm(md).content };
    replaceMarkdown(doc, '### Montag', '### Mittwoch', o);
    replaceMarkdown(doc, '- [ ] 5', '- [x] 5', o);
    replaceMarkdown(doc, '2027-07-01 08:30', '2027-07-02', o);
    expect(docToMarkdown(doc)).toContain('### Mittwoch\n\nMathe');
    expect(docToMarkdown(doc)).toContain('- [x] 5');
    expect(docToMarkdown(doc)).toContain(': 2027-07-02\n');
    expect(projectDoc(doc).blocks.map((b) => b.id)).toEqual(before);
    PMNode.fromJSON(schema, docToJson(doc)).check();
  });
});

describe('Bedienung', () => {
  let editor: Editor;
  const make = (content?: PmNode[]) => {
    editor = new Editor({ extensions, content: content ? { type: 'doc', content } : '' });
    return editor;
  };
  afterEach(() => editor.destroy());
  const apply = (tr: ReturnType<typeof addTab>) => editor.view.dispatch(tr!);
  const block = () => editor.state.doc.child(0);
  const key = (k: string) =>
    editor.view.someProp('handleKeyDown', (f) =>
      f(editor.view, new KeyboardEvent('keydown', { key: k })),
    );
  const titles = () => {
    const out: string[] = [];
    block().forEach((c) => out.push(String(c.attrs.title)));
    return out;
  };
  const active = () => activeTabIndex(editor.state, block());

  it('Reiter: einfügen, wechseln, anlegen, sortieren, umbenennen, löschen', () => {
    make().commands.insertTabs(['A', 'B']);
    expect(titles()).toEqual(['A', 'B']);
    editor.commands.insertContent('eins');
    expect(block().child(0).textContent).toBe('eins');

    // Wechsel nimmt den Cursor mit und ändert das Dokument nicht
    const doc = editor.state.doc;
    apply(activateTab(editor.state, 0, 1));
    expect([active(), editor.state.doc === doc]).toEqual([1, true]);
    editor.commands.insertContent('zwei');
    expect(block().child(1).textContent).toBe('zwei');

    apply(addTab(editor.state, 0, 'C'));
    expect([titles(), active()]).toEqual([['A', 'B', 'C'], 2]);
    apply(moveTab(editor.state, 0, 2, 0));
    expect([titles(), active()]).toEqual([['C', 'A', 'B'], 0]);
    expect(editor.state.selection.$from.node(2).attrs.title).toBe('C');
    apply(renameTab(editor.state, 0, 0, 'Neu'));
    apply(removeTab(editor.state, 0, 1));
    expect([titles(), active()]).toEqual([['Neu', 'B'], 1]);
    apply(removeTab(editor.state, 0, 0));
    expect(removeTab(editor.state, 0, 0)).toBeNull();
    // Kurz nacheinander Gelöschtes kommt gemeinsam zurück
    editor.commands.undo();
    expect(titles()).toEqual(['Neu', 'A', 'B']);
  });

  it('zeigt den Reiter mit dem Cursor oder einem gesuchten Block', () => {
    make([
      {
        type: 'tabs',
        attrs: { id: 't' },
        content: [
          { ...tab('A', p('eins')), attrs: { id: 'a' } },
          { ...tab('B', p('zwei')), attrs: { id: 'b' } },
        ],
      },
    ]);
    editor.commands.setTextSelection(block().child(0).nodeSize + 4);
    expect(active()).toBe(1);
    const first = editor.view.dom.querySelector('[data-type="tab"] p')!;
    revealInTabs(editor.view, first);
    expect(active()).toBe(0);
    expect(editor.view.dom.querySelectorAll('.is-active')).toHaveLength(1);
    // Änderungen anderer schalten nicht um
    editor.view.dispatch(editor.state.tr.insertText('x', 3).setMeta('y-sync$', {}));
    expect(active()).toBe(0);
  });

  it('Quiz: Enter führt durch die Zeilen, Rücktaste hält die Rollen', () => {
    make().commands.insertQuiz();
    const at = () => editor.state.selection.$from.parent.type.name;
    expect(at()).toBe('quizQuestion');
    editor.commands.insertContent('Frage');
    key('Enter');
    editor.commands.insertContent('A');
    key('Enter');
    expect(block().childCount).toBe(6);
    expect(at()).toBe('quizAnswer');
    key('Backspace');
    expect(block().childCount).toBe(5);
    expect(editor.state.selection.$from.parent.textContent).toBe('A');
    key('Delete');
    editor.commands.setTextSelection(block().child(0).nodeSize + 2);
    key('Backspace');
    expect([at(), block().child(1).textContent]).toEqual(['quizQuestion', 'A']);
    editor.commands.setTextSelection(block().nodeSize - 2);
    expect(at()).toBe('quizExplanation');
    key('Enter');
    expect([at(), editor.state.doc.childCount > 1]).toEqual(['paragraph', true]);
    block().check();
  });

  it('leeres Quiz verschwindet mit der Rücktaste', () => {
    make().commands.insertQuiz();
    key('Backspace');
    expect(block().type.name).toBe('paragraph');
  });

  it('zählt verschachtelte To-dos', () => {
    const item = (checked: boolean, ...more: PmNode[]): PmNode => ({
      type: 'taskItem',
      attrs: { checked },
      content: [p('x'), ...more],
    });
    make([
      { type: 'taskList', content: [item(true, { type: 'taskList', content: [item(false)] })] },
      { type: 'tabs', content: [tab('A', { type: 'taskList', content: [item(true)] })] },
    ]);
    expect(countTasks(editor.state.doc)).toEqual({ done: 2, total: 3 });
  });
});

describe('Countdown', () => {
  const now = new Date(2027, 2, 27, 22, 0, 0);
  it.each([
    ['ohne Datum', null, null, 'open', 0, 0],
    // Über die Zeitumstellung hinweg zählen Kalendertage
    ['Tage', '2027-03-29', null, 'future', 2, 0],
    ['heute', '2027-03-27', null, 'today', 0, 0],
    ['vorbei', '2027-03-20', null, 'past', 7, 0],
    ['Uhrzeit', '2027-03-27', '23:30', 'future', 0, 1],
    ['heute schon vorbei', '2027-03-27', '08:00', 'today', 0, 0],
  ] as const)('%s', (_n, date, time, phase, days, hours) => {
    expect(countdown(date, time, now)).toMatchObject({ phase, days, hours });
  });
});
