import { expect, test, type Page } from '@playwright/test';

/** Jotion wie Obsidian: Wikilinks, Rückverweise, Graph, Tagesnotizen, Tags, Vault-Export */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);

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
  return new URL(p.url()).pathname.split('/')[2]!;
}

/** Seite anlegen, ohne Umweg über die Seitenleiste */
const create = (p: Page, ws: string, title: string, scope = 'TEAM') =>
  p.evaluate(
    async ([w, t, s]) => {
      const res = await fetch(`/api/workspaces/${w}/pages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: t, scope: s }),
      });
      return ((await res.json()) as { id: string }).id;
    },
    [ws, title, scope] as const,
  );

const editor = (p: Page) => p.locator('.ProseMirror').first();

test('Wikilinks, Rückverweise und lokaler Graph', async ({ page }) => {
  const ws = await loginOwner(page);
  const target = await create(page, ws, `Photosynthese ${RUN}`);
  const source = await create(page, ws, `Biologie ${RUN}`);
  await page.goto(`/w/${ws}/p/${source}`);
  await editor(page).click();
  await page.keyboard.type(`Wir lernen [[Photosynthese ${RUN}`);
  await expect(page.getByTestId('mention-menu')).toContainText(`Photosynthese ${RUN}`);
  await page.keyboard.press('Enter');
  await page.keyboard.type(' bis Montag');
  await expect(editor(page).locator('[data-testid="mention"]')).toHaveCount(1);

  // Rückverweis mit Textstelle
  await expect
    .poll(
      () =>
        page.evaluate(async (id) => {
          const res = await fetch(`/api/pages/${id}/backlinks`);
          return ((await res.json()) as unknown[]).length;
        }, target),
      { timeout: 20_000 },
    )
    .toBe(1);
  await page.goto(`/w/${ws}/p/${target}`);
  await page.getByTestId('backlinks-toggle').click();
  await expect(page.getByTestId('backlinks')).toContainText('Wir lernen');

  // Lokaler Graph über das Seitenmenü
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByTestId('show-in-graph').click();
  await page.waitForURL(/\/tools\/graph\?page=/);
  const graph = page.getByTestId('graph');
  await expect(graph).toHaveAttribute('data-nodes', '2');
  await expect(graph).toHaveAttribute('data-links', '1');
  await expect(page.getByTestId('graph-center')).toContainText(`Photosynthese ${RUN}`);

  // Ganzer Graph: suchen, auswählen, öffnen
  await page.getByTestId('graph-all').click();
  await page.waitForURL(/\/tools\/graph$/);
  await expect
    .poll(async () => Number(await graph.getAttribute('data-nodes')))
    .toBeGreaterThanOrEqual(2);
  await page.getByTestId('graph-search').fill(`Biologie ${RUN}`);
  await expect(page.getByTestId('graph-results').getByRole('button')).toHaveCount(1);
  await page.getByTestId('graph-search').press('Enter');
  await expect(page.getByTestId('graph-selected')).toContainText('1 Verbindung');
  // Der gewählte Punkt liegt in der Mitte: Klick auf die Fläche öffnet seine Seite
  await expect(async () => {
    const box = (await page.getByTestId('graph-canvas').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForURL(new RegExp(source), { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
});

test('Tagesnotizen: heute öffnen, Kalender und Pfeile', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.getByTestId('nav-search').click();
  await page.getByTestId('quick-search-input').fill('tagesnotiz');
  await expect(page.getByTestId('quick-command-today')).toBeVisible();
  await page.getByTestId('quick-search-input').press('Enter');
  await page.waitForURL(/\/p\/[0-9a-f-]+$/);
  const today = page.url();
  await expect(page.getByTestId('day-nav')).toBeVisible();

  // Aus der Notiz in den Kalender, dort einen Tag im vorigen Monat anlegen
  await page.getByTestId('day-calendar').click();
  await page.waitForURL(/\/tools\/journal$/);
  await expect(page.getByTestId('journal-note').first()).toBeVisible();
  await expect(page.getByTestId('calendar-mark').first()).toBeVisible();
  const now = new Date();
  const past = new Date(now.getFullYear(), now.getMonth() - 1, 15);
  const day = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-15`;
  await page.getByTestId('calendar-picker').getByLabel('Vorheriger Monat').click();
  await page.locator(`[data-day="${day}"]`).click();
  await page.waitForURL(/\/p\/[0-9a-f-]+$/);
  await page.getByTestId('day-next').click();
  await page.waitForURL(today);
  await expect(page.getByTestId('day-prev')).toBeVisible();

  // Heute nochmal: dieselbe Notiz
  await page.goto(`/w/${ws}/tools/journal`);
  await page.getByTestId('journal-today').click();
  await page.waitForURL(today);
});

test('Tags: im Text, in der Übersicht und in der Schnellsuche', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await create(page, ws, `Lernplan ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await editor(page).click();
  await page.keyboard.type(`Heute #tag${RUN}x/mathe, Farbe #fff, Platz #1`);
  const tag = editor(page).locator('.jt-tag');
  await expect(tag).toHaveCount(1);
  await expect(tag).toHaveText(`#tag${RUN}x/mathe`);
  await expect
    .poll(() => page.evaluate(async (w) => (await fetch(`/api/workspaces/${w}/tags`)).text(), ws), {
      timeout: 20_000,
    })
    .toContain(`tag${RUN}x/mathe`);

  await tag.click();
  await page.waitForURL(/\/tools\/tags\?tag=/);
  await expect(page.getByTestId('tag-page')).toContainText(`Lernplan ${RUN}`);
  await expect(page.locator(`[data-tag="tag${RUN}x"]`)).toBeVisible();

  await page.getByTestId('nav-search').click();
  await page.getByTestId('quick-search-input').fill(`#tag${RUN}`);
  await expect(page.getByTestId(`quick-command-tag-tag${RUN}x`)).toBeVisible();
  await page.getByTestId('quick-search-input').press('Enter');
  await page.waitForURL(new RegExp(`tag=tag${RUN}x$`));
  await page.getByTestId('tag-page').click();
  await page.waitForURL(new RegExp(id));
});

test('Export als Obsidian-Vault über Seitenmenü und Schnellsuche', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await create(page, ws, `Export ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  const one = page.waitForEvent('download');
  await page.getByTestId('export-obsidian').click();
  expect((await one).suggestedFilename()).toBe(`Export ${RUN}.zip`);
  await page.getByTestId('nav-search').click();
  await page.getByTestId('quick-search-input').fill('> obsidian-vault');
  const all = page.waitForEvent('download');
  await page.getByTestId('quick-command-exportVault').click();
  expect((await all).suggestedFilename()).toMatch(/\.zip$/);
});
