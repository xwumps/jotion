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
  // Die wichtigsten Apps stehen von Anfang an in der Seitenleiste, der Rest auf der Übersicht
  await expect(page.getByTestId('pinned-tool-today')).toBeVisible();
  await expect(page.getByTestId('pinned-tool-focus')).toHaveCount(0);

  await page.getByTestId('nav-apps').click();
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
  await expect(page.getByTestId('pinned-tool-focus')).toHaveCount(0);
  await expect(page.getByTestId('pinned-tool-today')).toBeVisible();
});

test('Fokus-Timer: Klänge mischen, mit dem Timer starten und Vollbild', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/focus`);
  const sounds = page.getByTestId('focus-sounds');
  await page.getByTestId('focus-mix-beach').click();
  await expect(sounds).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('focus-sound-waves')).toHaveValue('80');
  await page.getByTestId('focus-sound-rain').fill('30');
  await sounds.getByTestId('focus-sounds-toggle').click();
  await expect(sounds).toHaveAttribute('data-playing', 'false');

  // Die Mischung bleibt gemerkt und spielt mit dem Timer
  await page.reload();
  await expect(page.getByTestId('focus-sound-rain')).toHaveValue('30');
  await expect(sounds).toHaveAttribute('data-playing', 'false');
  await page.getByTestId('focus-full-open').click();
  const full = page.getByTestId('focus-full');
  await full.getByTestId('focus-full-toggle').click();
  await expect(full.getByTestId('focus-full-time')).toHaveText(/:\d\d$/);
  await expect(full.getByTestId('focus-sounds-toggle')).toHaveAttribute('aria-pressed', 'true');
  await full.getByTestId('focus-full-toggle').click();
  await expect(full.getByTestId('focus-sounds-toggle')).toHaveAttribute('aria-pressed', 'false');
  await full.getByTestId('focus-full-close').click();
  await expect(full).toHaveCount(0);
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
});

test('Startseite: Tag, Schnellzugriff und eigene Farben', async ({ page }) => {
  await loginOwner(page);
  await expect(page.getByTestId('home-summary')).toContainText('Heute');
  await expect(page.getByTestId('home-tile-today')).toBeVisible();
  // Hinweis auf neue Apps: einmal geschlossen, bleibt er weg
  await page.getByTestId('home-news-close').click();
  await page.reload();
  await expect(page.getByTestId('home-tile-today')).toBeVisible();
  await expect(page.getByTestId('home-news')).toHaveCount(0);
  await page.getByTestId('home-task').click();
  await expect(page.getByTestId('quick-capture')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByTestId('home-hero').hover();
  await page.getByTestId('home-customize').click();
  await page.waitForURL(/\/settings\/appearance$/);
  await page.getByTestId('accent-green').click();
  await page.getByTestId('look-paper').click();
  await page.getByTestId('home-part-today').click();
  // Gilt nach dem Neuladen sofort, schon vor dem Start der App
  await page.reload();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-accent', 'green');
  await expect(html).toHaveAttribute('data-look', 'paper');
  await expect(page.getByTestId('accent-green')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('home-hero')).toBeVisible();
  await expect(page.getByTestId('home-today')).toHaveCount(0);
});

test('Startseite: Woche und Weitermachen', async ({ page }) => {
  await loginOwner(page);
  const ws = /\/w\/([^/]+)/.exec(page.url())![1]!;
  const csrf = { 'x-requested-with': 'jotion' };
  const made = await page.request.post(`/api/workspaces/${ws}/library`, {
    data: { kind: 'book', title: `Startseitenbuch ${Date.now()}`, status: 'active', total: 200 },
    headers: csrf,
  });
  expect(made.status()).toBe(201);
  const { title } = (await made.json()) as { title: string };
  const task = await page.request.post(`/api/workspaces/${ws}/quick-tasks`, {
    data: { text: 'Wochenleiste prüfen heute' },
    headers: csrf,
  });
  expect(task.ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId('home-library-item').filter({ hasText: title })).toBeVisible();
  // Die Schnellsuche findet das Buch auch
  await page.getByTestId('nav-search').click();
  await page.getByTestId('quick-search-input').fill(title.split(' ')[1]!);
  await page.getByRole('option', { name: title }).click();
  await page.waitForURL(/\/tools\/library\//);
  await page.goBack();
  const today = page.getByTestId('home-week-day').first();
  await expect(today).toContainText('Heute');
  await today.click();
  await page.waitForURL(/\/tools\/calendar\?day=/);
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
