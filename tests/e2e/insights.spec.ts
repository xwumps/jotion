import { expect, test, type Page } from '@playwright/test';

/** Rückblick: Zahlen aus echter Arbeit, Rückblick als Seite, Stufen ausblenden, Fokus vom Browser */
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

test('Fokus-Minuten aus dem Browser wandern einmal auf den Server', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/insights`);
  const total = page.getByTestId('insights-total-focus');
  await expect(total).toBeVisible();
  const before = Number((await total.textContent())!.replace(/\D/g, ''));
  await page.evaluate(() => {
    // Gestern: Andere Tests zählen die Minuten von heute
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
    localStorage.setItem('jotion:focus', JSON.stringify({ done: { [day]: 130 } }));
  });
  const sent = page.waitForResponse(
    (r) => r.url().endsWith('/focus-sessions') && r.request().method() === 'POST',
  );
  await page.goto(`/w/${ws}/tools/focus`);
  expect((await sent).ok()).toBe(true);
  await page.goto(`/w/${ws}/tools/insights`);
  await expect(total).toHaveText((before + 130).toLocaleString('de'));
  await page.reload();
  await expect(total).toHaveText((before + 130).toLocaleString('de'));
  await expect(page.getByTestId('badge-focusDay')).toHaveAttribute('data-done', 'true');
});

test('Rückblick zählt Arbeit, filtert Kacheln und legt die Woche als Seite an', async ({
  page,
}) => {
  const ws = await loginOwner(page);
  const title = `Bericht ${RUN}`;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, { data: { title } });
  expect(created.ok()).toBe(true);
  await page.goto(`/w/${ws}/tools/insights`);
  const today = page.getByTestId('insights-today');
  await expect(today).not.toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('insights-review')).toContainText(title);

  await page.getByTestId('insights-metric-cards').click();
  await expect(page.getByTestId('insights-metric-cards')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('insights-metric-pages').click();
  await expect(today).not.toHaveAttribute('data-value', '0');

  const week = (await page.getByTestId('review-title').textContent())!;
  await expect(page.getByTestId('review-next')).toBeDisabled();
  await page.getByTestId('review-prev').click();
  await expect(page.getByTestId('review-title')).not.toHaveText(week);
  await page.getByTestId('review-next').click();
  await expect(page.getByTestId('review-title')).toHaveText(week);
  await page.getByTestId('review-page').click();
  await page.waitForURL(/\/w\/[0-9a-f-]+\/(?!tools)/);
  await expect(page.locator('.ProseMirror').first()).toContainText(title);
});

test('Stufen und Abzeichen lassen sich ausblenden', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/insights`);
  await expect(page.getByTestId('insights-level')).toBeVisible();
  await page.getByTestId('insights-menu').click();
  await page.getByTestId('insights-toggle-levels').click();
  await expect(page.getByTestId('insights-badges')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('insights-metric-pages')).toBeVisible();
  await expect(page.getByTestId('insights-level')).toHaveCount(0);
  await page.getByTestId('insights-menu').click();
  await page.getByTestId('insights-toggle-levels').click();
  await expect(page.getByTestId('insights-level')).toBeVisible();
});

test('Handy: Der Rückblick passt auf 390 px', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/insights`);
  await expect(page.getByTestId('insights-calendar')).toBeVisible();
  // Heute ist ohne Wischen zu sehen
  await expect(page.getByTestId('insights-today')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await context.close();
});
