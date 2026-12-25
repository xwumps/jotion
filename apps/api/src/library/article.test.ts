import type { ArticleBlock } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { extractArticle } from './article';

const LONG =
  'Moore speichern mehr Kohlenstoff als alle Wälder der Erde zusammen, obwohl sie nur drei Prozent der Fläche bedecken, und genau deshalb lohnt sich ihr Schutz.';
const page = (main: string, extra = '') => `<!doctype html><html><head>
  <title>Moore &amp; Klima | Beispiel</title><meta name="author" content="Alex Beispiel">
  <style>p{color:red}</style><script>var a = "<p>kein Text</p>";</script></head><body>
  <nav><ul><li><a href="/">Start</a></li><li><a href="/x">Politik</a></li></ul></nav>
  <div class="cookie-banner"><p>Wir verwenden Cookies, um alles besser zu machen, wirklich alles.</p></div>
  ${main}
  <aside class="related"><h3>Mehr zum Thema</h3><a href="/a">Ein anderer Artikel, der hier nichts zu suchen hat</a></aside>
  ${extra}<footer><p>Impressum, Datenschutz, Kontakt und noch viel mehr Kleingedrucktes</p></footer></body></html>`;
const read = (html: string) => extractArticle(html, 'https://jotion.example.com/a/b', 'Moore');
const text = (b: ArticleBlock) => (b.k === 'img' ? `[${b.src}]` : b.r.map((r) => r.s).join(''));

describe('extractArticle', () => {
  it('findet den Haupttext samt Struktur und lässt Drumherum weg', () => {
    const a = read(
      page(`<article class="post"><header><h1>Moore</h1></header>
        <p>${LONG}</p><h2>Warum <em>nass</em>?</h2>
        <p>Ein <b>nasses</b> Moor ist <a href="../studie?a=1&amp;b=2">gut</a> &ndash; siehe <code>CO&#8322;</code>.</p>
        <figure><img src="data:image/gif;base64,x" data-src="/moor.jpg" alt="Ein  Moor"><figcaption>Bild: Alex</figcaption></figure>
        <ol><li>Erstens<li>Zweitens</ol><blockquote><p>${LONG}</p></blockquote>
        <pre><code>a  =  1
b = 2</code></pre></article>`),
    )!;
    expect(a.author).toBe('Alex Beispiel');
    expect(a.blocks.map((b) => [b.k, text(b)])).toEqual([
      ['p', LONG],
      ['h2', 'Warum nass?'],
      ['p', 'Ein nasses Moor ist gut – siehe CO₂.'],
      ['img', '[https://jotion.example.com/moor.jpg]'],
      ['p', 'Bild: Alex'],
      ['li', 'Erstens'],
      ['li', 'Zweitens'],
      ['quote', LONG],
      ['code', 'a  =  1\nb = 2'],
    ]);
    expect(a.blocks[2]).toEqual({
      k: 'p',
      r: [
        { s: 'Ein ' },
        { s: 'nasses', b: true },
        { s: ' Moor ist ' },
        { s: 'gut', a: 'https://jotion.example.com/studie?a=1&b=2' },
        { s: ' – siehe ' },
        { s: 'CO₂', c: true },
        { s: '.' },
      ],
    });
    expect(a.blocks[5]).toMatchObject({ n: 1 });
    expect(a.blocks[6]).toMatchObject({ n: 2 });
    expect(a.words).toBeGreaterThan(50);
  });

  it('übernimmt weder Skripte noch gefährliche Adressen', () => {
    const a = read(
      page(`<main><p onclick="x()">${LONG} <a href="javascript:alert(1)">klick</a></p>
        <img src="javascript:alert(1)"><svg onload="alert(1)"><p>svg</p></svg>
        <iframe src="https://boese.example.com"><p>rahmen</p></iframe>
        <p>${LONG}<script>alert('<p>x</p>')</script> &lt;script&gt;alert(1)&lt;/script&gt;</p></main>`),
    )!;
    // Maskiertes HTML bleibt Text, daraus wird nie ein Element
    expect(a.blocks.map(text)).toEqual([`${LONG} klick`, `${LONG} <script>alert(1)</script>`]);
    expect(JSON.stringify(a.blocks)).not.toMatch(/javascript:|onclick|onload|boese/);
  });

  it('kommt mit Absätzen aus <br>, Verschachtelung und offenen Tags zurecht', () => {
    const a = read(
      page(
        `<div class="content"><div>${LONG}<br><br>${LONG}<br>Neue Zeile</div><section><p>${LONG}<p>${LONG}</section></div>`,
      ),
    )!;
    expect(a.blocks.map(text)).toEqual([LONG, `${LONG}\nNeue Zeile`, LONG, LONG]);
  });

  it('meldet Seiten ohne Artikel', () => {
    expect(read(page('<h1>Willkommen</h1><a href="/a">Los</a>'))).toBeNull();
    expect(read('')).toBeNull();
    expect(read('<<<>< </ <p <!-- offen')).toBeNull();
  });

  it('bleibt bei kaputtem und riesigem HTML schnell und liefert speicherbaren Text', () => {
    const start = Date.now();
    read('<div>'.repeat(200_000));
    read(`<p>${'<b>'.repeat(50_000)}${LONG}`);
    read('<a b="'.repeat(100_000));
    read('<script>'.repeat(100_000));
    read(`<article>${`<p>${LONG}</p>`.repeat(20_000)}</article>`);
    expect(Date.now() - start).toBeLessThan(8000);
    const a = read(page(`<article><p>${LONG} &#xD800;\u0000&#1;x</p><p>${LONG}</p></article>`))!;
    expect(text(a.blocks[0]!)).toBe(`${LONG} x`);
  });
});
