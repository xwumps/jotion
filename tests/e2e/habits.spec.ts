import { expect, test, type Page } from '@playwright/test';

/** Gewohnheiten: anlegen, abhaken, Serie, Jahresübersicht, pausieren */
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

test('Gewohnheit anlegen, abhaken, Serie sehen und pausieren', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/habits`);
  await page.getByTestId('habit-new').click();
  await page.getByTestId('habit-name').fill(`Lesen ${RUN}`);
  await page.getByTestId('habit-save').click();
  const row = page.locator(`[data-testid="habit"][data-name="Lesen ${RUN}"]`);
  await expect(row).toBeVisible();
  await expect(row.getByTestId('habit-streak')).toHaveCount(0);

  await row.getByTestId('habit-today').click();
  await expect(row.getByTestId('habit-today')).toHaveAttribute('aria-checked', 'true');
  await row.getByTestId('habit-day').last().click();
  await expect(row.getByTestId('habit-streak')).toContainText('2');
  await expect(page.getByTestId('habit-progress')).toHaveText('1 von 1 heute geschafft');
  await page.reload();
  await expect(row.getByTestId('habit-streak')).toContainText('2');

  await row.getByTestId('habit-open').click();
  await expect(page.getByTestId('habit-stats')).toContainText('2 Tage');
  await page.keyboard.press('Escape');

  await row.getByTestId('habit-menu').click();
  await page.getByTestId('habit-archive').click();
  await expect(row).toHaveCount(0);
  await expect(page.getByTestId('habits-paused')).toContainText('Pausiert (1)');
});
