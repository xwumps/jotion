import { describe, expect, it } from 'vitest';
import { extractRecipe } from './recipe-parser';

/** Nachgestellte Seiten in den Formen, die in freier Wildbahn vorkommen */
const page = (...blocks: unknown[]) =>
  `<html><head>${blocks
    .map(
      (b) =>
        `<script type="application/ld+json">${typeof b === 'string' ? b : JSON.stringify(b)}</script>`,
    )
    .join('')}</head><body><p>Text</p></body></html>`;
const base = 'https://kochen.example.com/rezepte/1';

describe('JSON-LD', () => {
  it('einfaches Rezept, Schritte als ein Text mit Umbrüchen', () => {
    const r = extractRecipe(
      page({
        '@context': 'http://schema.org',
        '@type': 'Recipe',
        name: 'K&auml;sesp&auml;tzle',
        image: '/bilder/1.jpg',
        recipeYield: '4 Portionen',
        prepTime: 'PT20M',
        cookTime: 'PT0H25M',
        recipeCategory: 'Hauptspeise',
        recipeIngredient: ['400 g Mehl', ' 4 Ei(er) ', '', '200&nbsp;g Bergk&auml;se'],
        recipeInstructions: '1. Teig r&uuml;hren.\n2. Schaben.\r\n3. Mit K&auml;se schichten.',
        nutrition: { '@type': 'NutritionInformation', calories: '650', sodiumContent: '800 mg' },
        keywords: 'Vegetarisch, Käse,vegetarisch',
      }),
      base,
    );
    expect(r).toMatchObject({
      title: 'Käsespätzle',
      image: 'https://kochen.example.com/bilder/1.jpg',
      servings: 4,
      servingsUnit: null,
      prepMinutes: 20,
      totalMinutes: 45,
      category: 'main',
      tags: ['Hauptspeise', 'vegetarisch', 'Käse'],
      ingredients: ['400 g Mehl', '4 Ei(er)', '200 g Bergkäse'],
      steps: ['Teig rühren.', 'Schaben.', 'Mit Käse schichten.'],
      nutrition: { calories: '650 kcal', salt: '2 g' },
    });
  });

  it('@graph mit Verweisen, HowToSection und HowToStep', () => {
    const r = extractRecipe(
      page(
        { '@type': 'Organization', name: 'Blog' },
        {
          '@graph': [
            { '@type': 'WebPage', name: 'Seite' },
            { '@type': 'ImageObject', '@id': '#bild', url: 'https://cdn.example.com/a.jpg' },
            { '@type': 'Person', '@id': '#alex', name: 'Alex' },
            {
              '@type': ['Recipe', 'NewsArticle'],
              name: 'Blueberry Muffins',
              author: { '@id': '#alex' },
              image: { '@id': '#bild' },
              recipeYield: ['12', '12 muffins'],
              totalTime: 'P0DT1H10M',
              recipeCuisine: ['American'],
              recipeIngredient: ['2 cups flour', '1/2 cup sugar'],
              recipeInstructions: [
                {
                  '@type': 'HowToSection',
                  name: 'Batter:',
                  itemListElement: [
                    { '@type': 'HowToStep', name: 'Mix', text: '<p>Mix <b>everything</b>.</p>' },
                    {
                      '@type': 'HowToStep',
                      itemListElement: [
                        { '@type': 'HowToDirection', text: 'Fold in berries.' },
                        { '@type': 'HowToTip', text: 'Gently.' },
                      ],
                    },
                  ],
                },
                {
                  '@type': 'HowToSection',
                  name: 'Bake',
                  itemListElement: { '@type': 'HowToStep', text: 'Bake 25 minutes.' },
                },
              ],
            },
          ],
        },
      ),
      base,
    );
    expect(r).toMatchObject({
      title: 'Blueberry Muffins',
      author: 'Alex',
      image: 'https://cdn.example.com/a.jpg',
      servings: 12,
      servingsUnit: 'muffins',
      totalMinutes: 70,
      category: 'baking',
      steps: [
        '# Batter',
        'Mix everything.',
        'Fold in berries. Gently.',
        '# Bake',
        'Bake 25 minutes.',
      ],
    });
  });

  it('Liste auf oberster Ebene, größtes Bild, Schritte als Texte', () => {
    const r = extractRecipe(
      page([
        { '@type': 'BreadcrumbList' },
        {
          '@type': 'https://schema.org/Recipe',
          name: 'Suppe',
          image: [
            { '@type': 'ImageObject', url: 'https://a.example.com/s.jpg', width: 200 },
            { '@type': 'ImageObject', url: 'https://a.example.com/l.jpg', width: 1200 },
          ],
          recipeYield: 2,
          ingredients: '1 l Brühe\n2 Karotten',
          recipeInstructions: ['Schritt 1: Kochen.', 'Pürieren.'],
        },
      ]),
      base,
    );
    expect(r).toMatchObject({
      image: 'https://a.example.com/l.jpg',
      servings: 2,
      category: 'soup',
      ingredients: ['1 l Brühe', '2 Karotten'],
      steps: ['Kochen.', 'Pürieren.'],
    });
  });

  it('kaputtes JSON wird repariert, unlesbares übersprungen', () => {
    const r = extractRecipe(
      page(
        '{nicht lesbar',
        '<!-- {"@type":"Recipe","name":"Brot","recipeIngredient":["500 g Mehl",],"recipeInstructions":"Kneten.\nBacken."} -->',
      ),
      base,
    );
    expect(r).toMatchObject({ title: 'Brot', ingredients: ['500 g Mehl'], category: 'baking' });
  });

  it('nichts Fremdes bleibt übrig', () => {
    const r = extractRecipe(
      page({
        '@type': 'Recipe',
        name: 'A &lt;img src=x onerror=alert(1)&gt; B',
        image: 'javascript:alert(1)',
        recipeIngredient: ['<a href="https://example.com">1 Ei</a>'],
        recipeInstructions: [
          { '@type': 'HowToStep', text: '&amp;lt;b&amp;gt;Kochen&amp;lt;/b&amp;gt;' },
        ],
      }),
      base,
    )!;
    expect(r).toMatchObject({ image: null, ingredients: ['1 Ei'], steps: ['Kochen'] });
    expect(r.title).not.toContain('<');
  });

  it('ohne Rezept nichts, tiefe Schachteln enden', () => {
    expect(extractRecipe(page({ '@type': 'Article', name: 'Text' }), base)).toBeNull();
    expect(extractRecipe(page({ '@type': 'Recipe', name: 'Leer' }), base)).toBeNull();
    expect(extractRecipe('', base)).toBeNull();
    expect(extractRecipe(page('['.repeat(5000) + ']'.repeat(5000)), base)).toBeNull();
    const start = Date.now();
    extractRecipe(
      page({
        '@type': 'Recipe',
        name: '<'.repeat(200_000),
        recipeIngredient: ['<p'.repeat(90_000)],
      }),
      base,
    );
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe('Mikrodaten', () => {
  it('liest itemprop, auch verschachtelt', () => {
    const r = extractRecipe(
      `<body><div itemscope itemtype="http://schema.org/Recipe">
        <h1 itemprop="name">Apfelkuchen</h1><img itemprop="image" src="kuchen.jpg">
        <span itemprop="author" itemscope itemtype="http://schema.org/Person"><b itemprop="name">Alex</b></span>
        <meta itemprop="totalTime" content="PT1H"><time itemprop="prepTime" datetime="PT20M">20 min</time>
        <span itemprop="recipeYield">12 Stück</span>
        <ul><li itemprop="recipeIngredient">3 <i>Äpfel</i></li><li itemprop="recipeIngredient">200 g Mehl</li></ul>
        <div itemprop="recipeInstructions"><ol><li>Teig kneten.</li><li>Äpfel darauf.</li></ol></div>
        <div itemprop="nutrition" itemscope><span itemprop="calories">210 kcal</span></div>
      </div></body>`,
      base,
    );
    expect(r).toMatchObject({
      title: 'Apfelkuchen',
      author: 'Alex',
      image: 'https://kochen.example.com/rezepte/kuchen.jpg',
      servings: 12,
      prepMinutes: 20,
      totalMinutes: 60,
      ingredients: ['3 Äpfel', '200 g Mehl'],
      steps: ['Teig kneten.', 'Äpfel darauf.'],
      nutrition: { calories: '210 kcal' },
    });
  });
});
