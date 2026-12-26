import { expect, test, type Page } from '@playwright/test';

/** Training: Plan übernehmen, Trainingsmodus samt Neuladen, Rekord, freie Aktivität, Auswertung */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** Eigener Workspace je Test: keine älteren Trainings, auch nicht bei einer Wiederholung */
async function freshWorkspace(p: Page): Promise<string> {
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
  return (await post(p, 'workspaces', { name: `Training ${RUN}` })).id;
}
const planCard = (p: Page, name: string) =>
  p.locator(`[data-testid="training-plan"][data-name="${name}"]`);
const post = async (p: Page, url: string, data: object) => {
  const res = await p.request.post(`/api/${url}`, { data });
  expect(res.ok()).toBe(true);
  return res.json();
};

test('Plan bauen, trainieren, neu laden und mit Rekord abschließen', async ({ page }) => {
  const ws = await freshWorkspace(page);
  const base = `workspaces/${ws}/training`;
  // Ein früheres Training, damit es etwas zu schlagen gibt
  const before = await post(page, `${base}/start`, { name: `Alt ${RUN}`, day: daysAgo(7) });
  await post(page, `training/workouts/${before.id}/finish`, {
    entries: [{ exercise: 'bench_press', rest: 60, sets: [{ weight: 60, reps: 8, done: true }] }],
  });

  await page.goto(`/w/${ws}/tools/training`);
  const name = `Drücken ${RUN}`;
  await page.getByTestId('training-plan-new').click();
  await page.getByTestId('training-plan-name').fill(name);
  await page.getByTestId('training-plan-add').click();
  await page.getByTestId('training-search').fill('bankdr');
  await page.getByTestId('training-pick-bench_press').click();
  await page.getByTestId('training-plan-sets').fill('2');
  // Eigene Übung anlegen und gleich übernehmen
  await page.getByTestId('training-plan-add').click();
  await page.getByTestId('training-search').fill(`Ringe ${RUN}`);
  await page.getByTestId('training-own-new').click();
  await expect(page.getByTestId('training-own-name')).toHaveValue(`Ringe ${RUN}`);
  await page.getByTestId('training-own-kind').selectOption('reps');
  await page.getByTestId('training-own-save').click();
  await expect(page.getByTestId('training-plan-item')).toHaveCount(2);
  await page.getByTestId('training-plan-sets').nth(1).fill('1');
  await page.getByTestId('training-plan-save').click();
  await expect(planCard(page, name)).toContainText('2 Übungen, 3 Sätze');

  await planCard(page, name).getByTestId('training-start').click();
  await page.waitForURL(/\/tools\/training\/session$/);
  await expect(page.getByTestId('training-current')).toHaveText('Bankdrücken');
  await expect(page.getByTestId('training-last')).toContainText('60 kg × 8');
  await expect(page.getByTestId('training-weight')).toHaveValue('60');
  await page.getByTestId('training-weight-more').click();
  await expect(page.getByTestId('training-weight')).toHaveValue('62,5');
  await page.getByTestId('training-check').click();
  await expect(page.getByTestId('training-rest')).toBeVisible();
  await expect(page.getByTestId('training-progress')).toContainText('1 von 3');

  // Auch ein Neuladen gleich nach dem Tippen verliert nichts, die Pause läuft weiter
  await page.reload();
  await expect(page.getByTestId('training-progress')).toContainText('1 von 3');
  await expect(page.getByTestId('training-set').first()).toContainText('62,5 kg × 8');
  await page.getByTestId('training-rest-skip').click();
  await expect(page.getByTestId('training-rest')).toHaveCount(0);
  await page.getByTestId('training-check').click();
  await expect(page.getByTestId('training-current')).toHaveText(`Ringe ${RUN}`);

  // Zur Übersicht und zurück
  await page.getByTestId('training-leave').click();
  await expect(page.getByTestId('training-running')).toContainText('2 von 3 Sätzen');
  await page.getByTestId('training-running').click();
  await page.getByTestId('training-reps').fill('15');
  await page.getByTestId('training-check').click();
  await page.getByTestId('training-all-done').click();
  await expect(page.getByTestId('training-summary')).toContainText('Geschafft!');
  await expect(page.getByTestId('training-new-records')).toContainText('62,5 kg');
  await expect(page.getByTestId('training-new-records')).toContainText('bisher 60 kg');
  await page.getByTestId('training-close').click();

  const row = page.locator(`[data-testid="training-workout"][data-name="${name}"]`);
  await expect(row).toContainText('3 Sätze');
  await expect(page.getByTestId('training-goal')).toContainText('1 Trainingstag diese Woche');

  // Tippfehler im fertigen Training berichtigen
  await row.click();
  await page.getByTestId('training-workout-set').first().click();
  await page.getByTestId('training-weight').fill('65');
  await page.getByTestId('training-workout-save').click();
  await expect(page.getByTestId('training-workout-dialog')).toHaveCount(0);

  await page.getByTestId('training-tab-stats').click();
  await expect(page.getByTestId('training-today')).not.toHaveAttribute('data-value', '0');
  await expect(
    page.locator('[data-testid="training-record"][data-exercise="bench_press"]'),
  ).toContainText('65 kg');
  await page.getByTestId('training-course-exercise').selectOption('bench_press');
  await expect(page.getByRole('img', { name: 'Bestes Gewicht bei Bankdrücken' })).toBeVisible();
  await page.getByTestId('training-metric-volume').click();
  await expect(page.getByRole('group', { name: 'Volumen bei Bankdrücken' })).toBeVisible();
});

test('Lauf eintragen, Wochenziel setzen, Stand auf der Seite Apps', async ({ page }) => {
  const ws = await freshWorkspace(page);
  await page.goto(`/w/${ws}/tools/training`);
  await page.getByTestId('training-log-run').click();
  await page.getByTestId('training-log-time').fill('abc');
  await expect(page.getByTestId('training-log-save')).toBeDisabled();
  await page.getByTestId('training-log-time').fill('25:30');
  await page.getByTestId('training-log-km').fill('5,2');
  await page.getByTestId('training-note').fill(`Am Fluss ${RUN}`);
  await page.getByTestId('training-log-save').click();
  const row = page.getByTestId('training-workout').filter({ hasText: `Am Fluss ${RUN}` });
  await expect(row).toContainText('5,2 km');

  await page.getByTestId('training-goal').click();
  await page.getByTestId('training-goal-1').click();
  await expect(page.getByTestId('training-goal')).toContainText('Wochenziel erreicht');
  await page.goto(`/w/${ws}/tools`);
  await expect(page.getByText('1 von 1 Trainingstagen diese Woche')).toBeVisible();
});

test.describe('am Handy', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Beispielplan übernehmen und mit dem Daumen trainieren', async ({ page }) => {
    const ws = await freshWorkspace(page);
    await page.goto(`/w/${ws}/tools/training`);
    await expect(page.getByTestId('training-empty')).toBeVisible();
    await page.getByTestId('training-adopt-home').click();
    await planCard(page, 'Ganzkörper zu Hause').getByTestId('training-start').click();
    await page.waitForURL(/\/session$/);

    // Satz auf Zeit: läuft herunter und hakt sich beim Anhalten ab
    await expect(page.getByTestId('training-current')).toHaveText('Hampelmänner');
    await page.getByTestId('training-seconds').fill('2');
    await page.getByTestId('training-work-start').tap();
    await expect(page.getByTestId('training-progress')).toContainText('1 von');
    await expect(page.getByTestId('training-current')).toHaveText('Kniebeugen');

    const check = page.getByTestId('training-check');
    const box = (await check.boundingBox())!;
    expect(box.y).toBeGreaterThan(844 * 0.6);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide).toBeLessThanOrEqual(390);
    await check.tap();
    await expect(page.getByTestId('training-rest')).toBeVisible();

    page.on('dialog', (d) => void d.accept());
    await page.getByTestId('training-finish').tap();
    await expect(page.getByTestId('training-summary')).toBeVisible();
    await page.getByTestId('training-close').tap();
    await expect(page.getByTestId('training-running')).toHaveCount(0);

    // Freies Training verwerfen
    await page.getByTestId('training-start-free').tap();
    await page.getByTestId('training-exercise-first').tap();
    await page.getByTestId('training-pick-plank').tap();
    await expect(page.getByTestId('training-current')).toHaveText('Unterarmstütz (Plank)');
    await page.getByTestId('training-session-menu').tap();
    await page.getByTestId('training-discard').tap();
    await page.waitForURL(/\/tools\/training$/);
    await expect(page.getByTestId('training-running')).toHaveCount(0);
  });
});
