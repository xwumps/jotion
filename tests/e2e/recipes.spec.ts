import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';

/** Kochbuch: Rezept anlegen und importieren, umrechnen, Kochmodus, Wochenplan, Einkaufsliste */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);
const TITLE = `Pfannkuchen ${RUN}`;

async function loginOwner(p: Page): Promise<string> {
  await p.goto('/');
  await p.waitForURL(/\/setup$|\/login|\/w\//);
  if (p.url().endsWith('/setup')) {
    await p.getByLabel('Name', { exact: true }).fill(OWNER.name);
    await p.getByLabel('E-Mail').fill(OWNER.email);
    await p.getByLabel('Passwort').fill(OWNER.password);
    await p.getByLabel('Name des Workspace').fill('Familie');
    await p.getByRole('button', { name: 'Jotion einrichten' }).click();
  } else if (p.url().includes('/login')) {
    await p.getByLabel('E-Mail').fill(OWNER.email);
    await p.getByLabel('Passwort').fill(OWNER.password);
    await p.getByRole('button', { name: 'Anmelden' }).click();
  }
  await p.waitForURL(/\/w\/[0-9a-f-]+$/);
  return p.url().split('/w/')[1]!;
}
const card = (p: Page, title: string) =>
  p.locator(`[data-testid="recipe-card"][data-title="${title}"]`);
const item = (p: Page, name: string) =>
  p.locator(`[data-testid="shopping-item"][data-name="${name}"]`);

/** Legt das Rezept über die Schnittstelle an, damit jeder Test für sich läuft */
async function seed(p: Page, ws: string, title: string, extra: object = {}): Promise<string> {
  const res = await p.request.post(`/api/workspaces/${ws}/recipes`, {
    data: {
      title,
      servings: 4,
      category: 'main',
      ingredients: ['250 g Mehl', '3 Ei(er)', 'Salz'],
      steps: ['Mehl und Eier verrühren.', 'Danach 10 Minuten ruhen lassen.', 'Ausbacken.'],
      ...extra,
    },
  });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}
async function clearShopping(p: Page, ws: string) {
  const list = (await (await p.request.get(`/api/workspaces/${ws}/shopping`)).json()) as {
    id: string;
  }[];
  for (const { id } of list) await p.request.delete(`/api/shopping/${id}`);
}

test('Text einfügen, Portionen umrechnen, abhaken, bewerten, nach Zutat suchen', async ({
  page,
}) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/recipes`);
  await page.getByTestId('recipes-new').click();
  await page.getByTestId('recipes-new-paste').click();
  await page
    .getByTestId('recipe-paste')
    .fill(
      `${TITLE}\nZutaten für 4 Personen:\n250 g Mehl\n500 ml Milch\n3 Ei(er)\n\nZubereitung:\n1. Alles verrühren.\n2. 10 Minuten ruhen lassen.`,
    );
  await page.getByTestId('recipe-paste-read').click();
  await expect(page.getByTestId('recipe-title-input')).toHaveValue(TITLE);
  await expect(page.getByTestId('recipe-steps-input')).toHaveValue(
    'Alles verrühren.\n10 Minuten ruhen lassen.',
  );
  await page.getByTestId('recipe-tags-input').fill(`Süß${RUN}`);
  await page.getByTestId('recipe-save').click();
  await expect(page.getByTestId('recipe-title')).toHaveText(TITLE);

  const first = page.getByTestId('ingredient').first();
  await expect(first).toHaveText('250 g Mehl');
  await page.getByTestId('recipe-servings-more').click();
  await page.getByTestId('recipe-servings-more').click();
  await expect(page.getByTestId('recipe-servings')).toHaveText('6');
  await expect(first).toHaveText('375 g Mehl');
  await expect(page.getByTestId('ingredient').nth(2)).toHaveText('4½ Eier');
  await first.click();
  await expect(first).toHaveAttribute('aria-checked', 'true');
  const saved = page.waitForResponse((r) => r.url().endsWith('/mark'));
  await page.getByTestId('recipe-star-4').click();
  await saved;
  await page.getByTestId('recipe-note').fill('Mit Apfelmus');
  await page.waitForResponse((r) => r.request().method() === 'PATCH');
  await page.reload();
  await expect(page.getByTestId('recipe-star-4')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('recipe-note')).toHaveValue('Mit Apfelmus');

  await page.getByTestId('tool-up').click();
  await expect(card(page, TITLE)).toBeVisible();
  await page.getByTestId('recipes-search').fill(`eier milch süß${RUN}`);
  await expect(page.getByTestId('recipe-card')).toHaveCount(1);
  await page.getByTestId('recipes-search').fill(`lachs ${RUN}`);
  await expect(page.getByTestId('recipe-card')).toHaveCount(0);
  await page.getByTestId('recipes-search').fill('');
  await page.getByTestId('recipes-pantry').click();
  await page.getByTestId('pantry-input').fill('Mehl, Milch');
  await page.getByTestId('pantry-input').press('Enter');
  await expect(page.getByTestId('pantry-chip')).toHaveCount(2);
  await expect(card(page, TITLE)).toContainText('2 von 3 Zutaten da');
  await expect(card(page, TITLE)).toContainText('Fehlt: Ei');
});

test('Kochmodus: blättern, zwei Timer gleichzeitig, fertig', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await seed(page, ws, `Kochen ${RUN}`, {
    steps: [
      'Mehl und Eier verrühren.',
      'Erst 10 Minuten ruhen, dann 5 Sekunden warten.',
      'Backen.',
    ],
  });
  await page.goto(`/w/${ws}/tools/recipes/${id}?servings=8`);
  await page.getByTestId('recipe-cook').click();
  const mode = page.getByTestId('cook-mode');
  await expect(mode.getByTestId('cook-position')).toHaveText('Schritt 1 von 3');
  // Mengen im Schritt sind schon umgerechnet
  await expect(mode.getByTestId('cook-needed')).toContainText('500 g Mehl');
  await expect(mode.getByTestId('cook-needed')).toContainText('6 Eier');
  await page.keyboard.press('ArrowRight');
  await expect(mode.getByTestId('cook-position')).toHaveText('Schritt 2 von 3');
  await mode.getByTestId('step-timer').first().click();
  await mode.getByTestId('step-timer').nth(1).click();
  await expect(mode.getByTestId('cook-timer')).toHaveCount(2);
  await expect(mode.getByTestId('cook-timer').nth(1)).toHaveAttribute('data-ringing', 'true', {
    timeout: 10_000,
  });
  await mode.getByTestId('cook-timer').nth(1).getByTestId('cook-timer-stop').click();
  await expect(mode.getByTestId('cook-timer')).toHaveCount(1);

  // Der andere läuft nach dem Schließen weiter, der Kochmodus merkt sich den Schritt
  await mode.getByTestId('cook-close').click();
  await expect(mode).toHaveCount(0);
  await expect(page.getByTestId('cook-timer')).toContainText('9:');
  await page.getByTestId('cook-timer-stop').click();
  await page.getByTestId('recipe-cook').click();
  await expect(mode.getByTestId('cook-position')).toHaveText('Schritt 2 von 3');
  await mode.getByTestId('cook-next').click();
  await mode.getByTestId('cook-next').click();
  await expect(mode.getByTestId('cook-done')).toBeVisible();
  await mode.getByTestId('cook-finish').click();
  await expect(page.getByTestId('recipe-cooked')).toHaveText('Heute schon gekocht');
});

test('Wochenplan: eintragen, ziehen, für die Woche einkaufen', async ({ page }) => {
  const ws = await loginOwner(page);
  await clearShopping(page, ws);
  const title = `Plan ${RUN}`;
  const id = await seed(page, ws, title);
  await seed(page, ws, `Suppe ${RUN}`, { ingredients: ['0,75 kg Mehl', '1 Zwiebel'] });
  await page.goto(`/w/${ws}/tools/recipes/plan`);
  // Nächste Woche ist immer ganz in der Zukunft
  await page.getByTestId('plan-next').click();
  const cells = page.locator('[data-testid^="plan-cell-"]');
  const before = await page.getByTestId('plan-meal').count();
  await cells.nth(2).locator('[data-testid^="plan-add-"]').click();
  await page.getByTestId('plan-search').fill(title);
  await page.locator(`[data-testid="plan-choose"][data-title="${title}"]`).click();
  await expect(cells.nth(2)).toContainText(title);
  await cells.nth(4).locator('[data-testid^="plan-add-"]').click();
  await page.getByTestId('plan-search').fill(`Suppe ${RUN}`);
  await page.locator(`[data-testid="plan-choose"][data-title="Suppe ${RUN}"]`).click();
  await expect(cells.nth(4)).toContainText(`Suppe ${RUN}`);
  await cells.nth(0).locator('[data-testid^="plan-add-"]').click();
  await page.getByTestId('plan-search').fill(`Reste ${RUN}`);
  await page.getByTestId('plan-free').click();
  await expect(page.getByTestId('plan-meal')).toHaveCount(before + 3);

  const moved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await cells.nth(2).getByTestId('plan-meal').filter({ hasText: title }).dragTo(cells.nth(5));
  expect((await moved).ok()).toBe(true);
  await expect(cells.nth(5)).toContainText(title);
  // Auf dem Eintrag: doppelte Portionen
  await cells.nth(5).getByTestId('plan-meal').click();
  for (let i = 0; i < 4; i++) await page.getByTestId('plan-servings-more').click();
  await page.getByTestId('plan-meal-save').click();
  await expect(page.getByTestId('plan-meal-dialog')).toHaveCount(0);
  await page.reload();
  await page.getByTestId('plan-next').click();
  await expect(cells.nth(5)).toContainText(title);

  await page.getByTestId('plan-to-shopping').click();
  // 2 mal 250 g und 0,75 kg
  await expect(page.locator('[data-testid="need"][data-name="Mehl"]')).toContainText('1,25 kg');
  await expect(page.locator('[data-testid="need"][data-name="Salz"]')).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await page.locator('[data-testid="need"][data-name="Zwiebel"]').click();
  await page.getByTestId('to-shopping-save').click();
  await expect(page.getByTestId('to-shopping')).toHaveCount(0);
  await page.getByTestId('recipes-tab-shopping').click();
  await expect(item(page, 'Mehl').getByTestId('shopping-amount')).toHaveText('1,25 kg');
  await expect(item(page, 'Mehl')).toContainText(title);
  await expect(page.getByTestId('shopping-item')).toHaveCount(2);
  await page.request.delete(`/api/recipes/${id}`);
});

test('Einkaufsliste: zusammenzählen und live zwischen zwei Geräten abhaken', async ({
  page,
  browser,
}) => {
  const ws = await loginOwner(page);
  await clearShopping(page, ws);
  await page.goto(`/w/${ws}/tools/recipes/shopping`);
  const phone = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 390, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const other = await phone.newPage();
  await other.goto(`/w/${ws}/tools/recipes/shopping`);
  await expect(other.getByTestId('shopping-empty')).toBeVisible();

  await page.getByTestId('shopping-add').fill('Milch, 6 Eier, 1,5 kg Kartoffeln');
  await page.getByTestId('shopping-add').press('Enter');
  await expect(page.getByTestId('shopping-dairy').getByTestId('shopping-item')).toHaveCount(2);
  await expect(item(other, 'Kartoffeln').getByTestId('shopping-amount')).toHaveText('1,5 kg');
  await page.getByTestId('shopping-add').fill('500 g Kartoffeln');
  await page.getByTestId('shopping-add').press('Enter');
  await expect(item(other, 'Kartoffeln').getByTestId('shopping-amount')).toHaveText('2 kg');

  await item(other, 'Milch').getByTestId('shopping-toggle').tap();
  await expect(other.getByTestId('shopping-count')).toHaveText('1 von 3');
  await expect(item(page, 'Milch')).toHaveAttribute('data-done', 'true');
  await expect(item(page, 'Milch')).toContainText('Abgehakt von');
  // Mit dem Finger gut zu treffen
  expect(
    (await item(other, 'Eier').getByTestId('shopping-toggle').boundingBox())!.height,
  ).toBeGreaterThan(48);
  expect(
    await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);

  await item(page, 'Eier').getByTestId('shopping-edit').click();
  await page.getByTestId('shopping-item-text').fill('10 Bio-Eier');
  await page.getByTestId('shopping-item-save').click();
  await expect(item(other, 'Bio-Eier').getByTestId('shopping-amount')).toHaveText('10');
  await page.getByTestId('shopping-clear').click();
  await expect(item(other, 'Milch')).toHaveCount(0);
  await phone.close();
});

test.describe('Import', () => {
  // Im Docker-Stack erreicht der Server die Testseite auf diesem Rechner nicht
  test.skip(process.env.JOTION_E2E_DOCKER === '1', 'Testseite nur lokal erreichbar');
  let site: Server;
  let base = '';
  test.beforeAll(async () => {
    const recipe = {
      '@graph': [
        {
          '@type': 'Recipe',
          name: `Linsensuppe ${RUN}`,
          recipeYield: '4 Portionen',
          totalTime: 'PT40M',
          recipeIngredient: ['250 g Linsen', '2 Karotten'],
          recipeInstructions: [{ '@type': 'HowToStep', text: '30 Minuten kochen.' }],
          nutrition: { calories: '420 kcal' },
        },
      ],
    };
    site = createServer((_, res) =>
      res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(`<script type="application/ld+json">${JSON.stringify(recipe)}</script>`),
    );
    await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });
  test.afterAll(() => new Promise((r) => site.close(r)));

  test('Rezept per Link holen und nur für mich behalten', async ({ page }) => {
    const ws = await loginOwner(page);
    const title = `Linsensuppe ${RUN}`;
    await page.goto(`/w/${ws}/tools/recipes`);
    await page.getByTestId('recipes-add').fill(`${base}/suppe`);
    await page.getByTestId('recipes-add-save').click();
    await card(page, title).getByTestId('recipe-open').click();
    await expect(page.getByTestId('recipe-title')).toHaveText(title);
    await expect(page.getByTestId('ingredient')).toHaveText(['250 g Linsen', '2 Karotten']);
    await expect(page.getByText('420 kcal')).toBeVisible();
    await page.getByTestId('recipe-menu').click();
    await page.getByTestId('recipe-toggle-private').click();
    await expect(page.getByText('Nur für mich')).toBeVisible();
  });
});
