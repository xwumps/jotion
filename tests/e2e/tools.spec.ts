import { expect, test, type Page } from '@playwright/test';

/** Werkzeuge: Übersicht, Anheften, Befehle in der Schnellsuche, Fokus-Timer */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

async function loginOwner(p: Page) {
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
}

test('Werkzeuge: Übersicht, Anheften und Fokus-Timer', async ({ page }) => {
  await loginOwner(page);
  // Ohne Auswahl bleibt die Seitenleiste wie sie war
  await expect(page.getByTestId('pinned-tools')).toHaveCount(0);

  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('nav-tools').click();
  await expect(page.getByTestId('tools')).toBeVisible();
  await page.getByTestId('tool-pin-focus').click();
  await expect(page.getByTestId('pinned-tool-focus')).toBeVisible();
  await page.reload();
  await page.getByTestId('pinned-tool-focus').click();

  await page.getByTestId('focus-preset-45').click();
  await expect(page.getByTestId('focus-time')).toHaveText('45:00');
  await page.getByTestId('focus-toggle').click();
  await expect(page.getByTestId('focus-time')).toHaveText(/^44:5\d$/);

  // Läuft auf anderen Seiten und nach dem Neuladen weiter
  await page.getByTestId('nav-home').click();
  await page.waitForURL(/\/w\/[0-9a-f-]+$/);
  await expect(page.getByTestId('focus-pill')).toContainText('44:');
  await page.reload();
  await expect(page.getByTestId('focus-pill')).toContainText('44:');

  // Ablauf: Endzeit in die Vergangenheit setzen, die Pause wartet
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('jotion:focus')!);
    localStorage.setItem('jotion:focus', JSON.stringify({ ...s, endsAt: Date.now() + 1500 }));
  });
  await page.reload();
  await expect(page.getByText('Geschafft! Zeit für eine Pause.')).toBeVisible();
  await expect(page.getByTestId('focus-pill')).toHaveCount(0);
  await page.getByTestId('pinned-tool-focus').click();
  await expect(page.getByTestId('focus-phase')).toHaveText('Pause');
  await expect(page.getByTestId('focus-today')).toContainText('45');
  await page.getByTestId('tool-pin-focus').click();
  await expect(page.getByTestId('pinned-tools')).toHaveCount(0);
});

test('Schnellsuche: Befehle ausführen', async ({ page }) => {
  await loginOwner(page);
  await page.getByTestId('nav-search').click();
  const input = page.getByTestId('quick-search-input');
  await input.fill('>');
  await expect(page.getByTestId('quick-command-newPage')).toBeVisible();
  await expect(page.getByTestId('search-filters')).toHaveCount(0);
  await input.fill('pomodoro');
  await expect(page.getByTestId('quick-command-tool-focus')).toBeVisible();
  await input.press('Enter');
  await page.waitForURL(/\/tools\/focus$/);
  await page.getByTestId('nav-search').click();
  await input.fill('> papierkorb');
  await input.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Papierkorb' })).toBeVisible();
});
