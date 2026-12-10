import { devices, expect, test, type Page } from '@playwright/test';

/** 1.2: Bedienung auf dem Handy (Touch, kein Drüberfahren). */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7'];
test.use({ ...pixel, locale: 'de-DE' });

async function login(p: Page) {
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
  await p.waitForURL(/\/w\/[0-9a-f-]+/);
}

/** Langes Drücken mit dem Finger (Touch-Ereignisse über CDP). */
async function longPress(p: Page, x: number, y: number, ms = 700) {
  const cdp = await p.context().newCDPSession(p);
  const point = [{ x, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  await p.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('Seitenmenü per sichtbarem ⋯ und per langem Drücken, Blockmenü im Editor', async ({
  page,
}) => {
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const title = `Handy ${Date.now().toString(36).slice(-5)}`;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title, scope: 'TEAM' },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };

  await page.goto(`/w/${ws}`);
  await page.getByTestId('mobile-menu').tap();
  const item = page.locator(`[data-testid="tree-item"][data-title="${title}"]`);
  await expect(item).toBeVisible();

  // ⋯ ist ohne Drüberfahren sichtbar
  const more = item.getByRole('button', { name: 'Weitere Aktionen' });
  await expect(more).toBeVisible();
  expect(await more.evaluate((el) => getComputedStyle(el.parentElement!).opacity)).toBe('1');

  // Langes Drücken öffnet dasselbe Menü und navigiert nicht (erst nach dem Einblenden messen)
  await item.scrollIntoViewIfNeeded();
  await expect(item).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(400);
  const box = (await item.boundingBox())!;
  await longPress(page, box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('menuitem', { name: 'In den Papierkorb' })).toBeVisible();
  expect(page.url()).not.toContain(id);
  await page.keyboard.press('Escape');

  // Editor: Blockgriff erscheint am Block mit dem Cursor, Antippen öffnet das Blockmenü
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  await page.keyboard.type('Erster Absatz');
  await page.getByTestId('block-menu-trigger').tap();
  await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeVisible();
});
