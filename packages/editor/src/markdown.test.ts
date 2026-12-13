import { getSchema } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { jotionExtensions } from './extensions';
import { markdownToPm, pmToHtml, pmToMarkdown } from './markdown';

/** Phase 12: Markdown-Import und -Export gegen das echte Schema. */
const schema = getSchema(jotionExtensions({ collaborative: true }));
const valid = (content: unknown[]) => PMNode.fromJSON(schema, { type: 'doc', content }).check();

const MD = `# Reiseplan

Abfahrt am **Samstag** um *acht*, siehe [Karte](https://example.com/karte).

## Packliste

- [x] Zelt
- [ ] Schlafsack

1. Erstens
2. Zweitens
   - verschachtelt

> Zitat mit \`Code\`

\`\`\`ts
const a = 1;
\`\`\`

| Tag | Ort |
| --- | --- |
| Sa | Hamburg |

![Strand](bilder/strand.png)

---

<script>alert(1)</script>
`;

describe('Markdown', () => {
  it('Import: Titel aus H1, alle Blöcke gültig im Schema, kein Roh-HTML', () => {
    const r = markdownToPm(MD, {
      titleFromHeading: true,
      resolveImage: (src) => (src === 'bilder/strand.png' ? '/api/files/abc' : null),
    });
    expect(r.title).toBe('Reiseplan');
    expect(() => valid(r.content)).not.toThrow();
    const types = r.content.map((n) => n.type);
    expect(types).toEqual([
      'paragraph',
      'heading',
      'taskList',
      'orderedList',
      'blockquote',
      'codeBlock',
      'table',
      'image',
      'horizontalRule',
      'paragraph',
    ]);
    expect(r.content[2]!.content!.map((i) => i.attrs?.checked)).toEqual([true, false]);
    expect(r.content[7]!.attrs).toMatchObject({ src: '/api/files/abc', caption: 'Strand' });
    const para = r.content[0]!.content!;
    expect(para.find((n) => n.text === 'Samstag')!.marks).toEqual([{ type: 'bold' }]);
    expect(para.find((n) => n.text === 'Karte')!.marks).toEqual([
      { type: 'link', attrs: { href: 'https://example.com/karte' } },
    ]);
    // Skript bleibt Text
    expect(JSON.stringify(r.content.at(-1))).toContain('<script>');
  });

  it('unsichere Links und Bilder werden verworfen', () => {
    const r = markdownToPm('[x](javascript:alert(1)) ![b](javascript:x)');
    expect(JSON.stringify(r.content)).not.toContain('javascript');
  });

  it('Export nach Markdown und zurück erhält Struktur und Formatierung', () => {
    const { content } = markdownToPm(MD, {
      titleFromHeading: true,
      resolveImage: () => 'bild.png',
    });
    const md = pmToMarkdown('Reiseplan', content);
    expect(md).toContain('# Reiseplan');
    expect(md).toContain('- [x] Zelt');
    expect(md).toContain('**Samstag**');
    expect(md).toContain('| Sa | Hamburg |');
    expect(md).toContain('![Strand](bild.png)');
    const again = markdownToPm(md, { titleFromHeading: true, resolveImage: (s) => s });
    expect(again.title).toBe('Reiseplan');
    expect(again.content.map((n) => n.type)).toEqual(content.map((n) => n.type));
  });

  it('HTML-Export maskiert Inhalte', () => {
    const html = pmToHtml('<Titel>', [
      { type: 'paragraph', content: [{ type: 'text', text: '<b>fett</b>' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:1' } }] },
        ],
      },
    ]);
    expect(html).toContain('&lt;Titel&gt;');
    expect(html).toContain('&lt;b&gt;fett&lt;/b&gt;');
    expect(html).not.toContain('javascript');
  });

  it('Notion-Export: Callouts, Toggles und Formeln werden zu echten Blöcken', () => {
    const notion = [
      '<aside>',
      '💡 Merke dir **das** hier',
      '',
      'Zweiter Absatz',
      '',
      '</aside>',
      '',
      '<aside>',
      '<img src="https://example.com/icon.png" alt="x" width="40px" />',
      'Mit Bild-Icon',
      '</aside>',
      '',
      '<details>',
      '<summary>Mehr anzeigen</summary>',
      '',
      '- Punkt eins',
      '',
      '</details>',
      '',
      '$$',
      'E = mc^2',
      '$$',
      '',
      'Inline $a^2 + b^2$ und Preise 5 $ bis 10 $ bleiben Text.',
    ].join('\n');
    const { content } = markdownToPm(notion);
    expect(() => valid(content)).not.toThrow();
    expect(content.map((n) => n.type)).toEqual([
      'callout',
      'callout',
      'details',
      'mathBlock',
      'paragraph',
    ]);
    expect(content[0]!.attrs).toEqual({ icon: '💡' });
    expect(content[0]!.content!.map((n) => n.type)).toEqual(['paragraph', 'paragraph']);
    expect(JSON.stringify(content[0])).toContain('"bold"');
    expect(content[1]!.attrs).toEqual({ icon: '💡' });
    expect(JSON.stringify(content[1])).not.toContain('img');
    expect(JSON.stringify(content[2])).toContain('Mehr anzeigen');
    expect(content[3]!.attrs).toEqual({ latex: 'E = mc^2' });
    const inl = content[4]!.content!;
    expect(inl.filter((n) => n.type === 'mathInline').map((n) => n.attrs?.latex)).toEqual([
      'a^2 + b^2',
    ]);
    expect(JSON.stringify(inl)).toContain('5 $ bis 10 $');
  });

  it('Callouts, Toggles und Formeln überleben Export und Import', () => {
    const content = [
      {
        type: 'callout',
        attrs: { icon: '🚀' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Start' }] }],
      },
      {
        type: 'details',
        content: [
          { type: 'detailsSummary', content: [{ type: 'text', text: 'Zusammenfassung' }] },
          {
            type: 'detailsContent',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Innen' }] }],
          },
        ],
      },
      { type: 'mathBlock', attrs: { latex: '\\sum_{i=1}^n i' } },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Kostet $5, ' },
          { type: 'mathInline', attrs: { latex: 'x_1' } },
        ],
      },
    ];
    expect(() => valid(content)).not.toThrow();
    const md = pmToMarkdown('Test', content);
    const again = markdownToPm(md, { titleFromHeading: true }).content;
    expect(() => valid(again)).not.toThrow();
    expect(again.map((n) => n.type)).toEqual(['callout', 'details', 'mathBlock', 'paragraph']);
    expect(again[0]!.attrs).toEqual({ icon: '🚀' });
    expect(again[2]!.attrs).toEqual({ latex: '\\sum_{i=1}^n i' });
    expect(JSON.stringify(again[3])).toContain('Kostet $5, ');
    expect(again[3]!.content!.at(-1)).toEqual({ type: 'mathInline', attrs: { latex: 'x_1' } });
  });

  it('Toggle-Überschriften behalten ihre Stufe in Markdown und HTML', () => {
    const content = [
      {
        type: 'details',
        content: [
          {
            type: 'detailsSummary',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Kapitel' }],
          },
          {
            type: 'detailsContent',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Innen' }] }],
          },
        ],
      },
    ];
    expect(() => valid(content)).not.toThrow();
    const md = pmToMarkdown('Test', content);
    expect(md).toContain('<summary><h2>Kapitel</h2></summary>');
    const again = markdownToPm(md, { titleFromHeading: true }).content;
    expect(() => valid(again)).not.toThrow();
    expect(again[0]!.content![0]).toEqual({
      type: 'detailsSummary',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Kapitel' }],
    });
    expect(pmToHtml('Test', content)).toContain('<summary><h2>Kapitel</h2></summary>');
  });

  it('HTML-Export zeigt Inline-Formeln, Farben und Callouts', () => {
    const html = pmToHtml('Test', [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'rot', marks: [{ type: 'textColor', attrs: { color: 'red' } }] },
          {
            type: 'text',
            text: 'gelb',
            marks: [{ type: 'backgroundColor', attrs: { color: 'yellow' } }],
          },
          { type: 'mathInline', attrs: { latex: 'x^2 < 3' } },
        ],
      },
      {
        type: 'callout',
        attrs: { icon: '💡' },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
        ],
      },
    ]);
    expect(html).toContain('<span style="color:#d44c47">rot</span>');
    expect(html).toContain('<mark style="background:#fbf3db">gelb</mark>');
    expect(html).toContain('<code class="math">x^2 &lt; 3</code>');
    expect(html).toContain(
      '<aside class="callout"><span>💡</span><div><p>a</p>\n<p>b</p></div></aside>',
    );
  });

  it('Eingebettete Datenbanken werden zu Links auf ihre CSV-Datei', () => {
    const content = [
      { type: 'database', attrs: { databaseId: 'db1' } },
      { type: 'horizontalRule' },
      { type: 'database', attrs: { databaseId: 'fremd' } },
    ];
    const opts = {
      pageLink: (id: string) => (id === 'db1' ? { title: 'Liste', href: 'Seite/Liste.csv' } : null),
    };
    expect(pmToMarkdown('Seite', content, opts)).toBe(
      '# Seite\n\n[Liste](Seite/Liste.csv)\n\n---\n',
    );
    expect(pmToHtml('Seite', content, opts)).toContain(
      '<p class="page-link"><a href="Seite/Liste.csv">Liste</a></p>',
    );
  });
});
