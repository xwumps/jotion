import { expect, test, type Page } from '@playwright/test';

/** Bedienung: Starthilfe auf leeren Seiten, Slash-Menü nach Gruppen, eine Kopfzeile am Handy */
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
  return p.url().split('/w/')[1]!;
}

async function createPage(p: Page, ws: string, title: string, parentId?: string): Promise<string> {
  const res = await p.request.post(`/api/workspaces/${ws}/pages`, {
    headers: { origin: new URL(p.url()).origin },
    data: parentId ? { title, parentId } : { title },
  });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

test('Leere Seite: Starthilfe fügt Blöcke ein und verschwindet', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await createPage(page, ws, `Start ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await page.getByTestId('starter-database').click();
  await expect(page.getByTestId('empty-hint')).toHaveCount(0);
  await expect(page.locator('[data-type="database"]')).toBeVisible();
  // Danach geht es hinter der Datenbank weiter, sie bleibt stehen
  await page.keyboard.type('Weiter im Text');
  await expect(page.locator('.ProseMirror p', { hasText: 'Weiter im Text' })).toBeVisible();
  await expect(page.locator('[data-type="database"]')).toBeVisible();
});

test('Slash-Menü zeigt alle Blöcke nach Gruppen und zuletzt benutzte zuerst', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await createPage(page, ws, `Slash ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await page.locator('.ProseMirror').click();
  const menu = page.getByTestId('slash-menu');
  await page.keyboard.type('/');
  await expect(menu).toContainText('Medien');
  await expect(menu).toContainText('Daten');
  await expect(menu).toContainText('Farben');
  for (const q of ['trennlinie', 'zitat']) {
    await page.keyboard.type(q);
    await expect(menu.getByRole('option')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await page.keyboard.type('/');
    await expect(menu).toBeVisible();
  }
  await expect(menu).toContainText('Zuletzt benutzt');
  await expect(menu.getByRole('option').first()).toContainText('Zitat');
});

test('Handy: Seiten haben nur eine Kopfzeile mit dem Menü-Knopf', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ws = await loginOwner(page);
  const parent = await createPage(page, ws, `Oben ${RUN}`);
  const id = await createPage(page, ws, `Unten ${RUN}`, parent);
  await page.goto(`/w/${ws}/p/${id}`);
  await expect(page.locator('header').getByTestId('mobile-menu')).toBeVisible();
  await expect(page.getByTestId('mobile-menu')).toHaveCount(1);
  await page.getByTestId('mobile-menu').click();
  await expect(page.getByTestId('nav-home')).toBeInViewport();
  await page.getByTestId('nav-home').click();
  await page.waitForURL(/\/w\/[0-9a-f-]+$/);
  await expect(page.getByTestId('mobile-menu')).toHaveCount(1);
});

test('Handy: Leiste unten führt zu den wichtigsten Orten, auf Seiten fehlt sie', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ws = await loginOwner(page);
  await page.getByTestId('tab-calendar').click();
  await page.waitForURL(/\/tools\/calendar$/);
  await expect(page.getByTestId('tab-calendar')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('tab-add').click();
  await expect(page.getByTestId('quick-capture')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('tab-apps').click();
  await page.waitForURL(/\/tools$/);
  const id = await createPage(page, ws, `Ohne Leiste ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await expect(page.locator('header').getByTestId('mobile-menu')).toBeVisible();
  await expect(page.getByTestId('tab-bar')).toHaveCount(0);
  await page.goto(`/w/${ws}`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId('tab-bar')).toBeHidden();
});
