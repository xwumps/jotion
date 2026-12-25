import { expect, test, type Page } from '@playwright/test';

/** Noten: Fach, Noten, Ziel, Was-wäre-wenn, Notensystem und Abi-Rechner */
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

const card = (page: Page, name: string) =>
  page.locator(`[data-testid="grade-subject-card"][data-name="${name}"]`);

test('Fach anlegen, Noten eintragen, Ziel und gedachte Noten', async ({ page }) => {
  const ws = await loginOwner(page);
  const name = `Mathe ${RUN}`;
  await page.goto(`/w/${ws}/tools/grades`);
  await page.getByTestId('grades-new-subject').click();
  await page.getByTestId('grade-subject-name').fill(name);
  await page.getByTestId('grade-subject-save').click();
  await expect(card(page, name)).toBeVisible();
  await card(page, name).click();

  await page.getByTestId('grade-add').click();
  await page.getByTestId('grade-pick-2').click();
  await page.getByTestId('grade-note').fill('Klausur Analysis');
  await page.getByTestId('grade-save').click();
  await expect(page.getByTestId('grade-dialog')).toHaveCount(0);
  await page.getByTestId('grade-add').click();
  await page.getByTestId('grade-number').fill('3');
  await page.getByTestId('grade-kind-oral').click();
  await page.getByTestId('grade-save').click();
  await expect(page.getByTestId('grade-item')).toHaveCount(2);
  await expect(page.getByTestId('grade-detail-average')).toHaveText('2,50');

  // Ziel 2: Mit einer Note braucht es eine 1, mit zwei Noten zweimal 1,5
  await page.getByTestId('planner-target').selectOption('2');
  await expect(page.getByTestId('planner-result')).toContainText('1');
  await expect(page.getByTestId('planner-result')).toContainText('oder besser');
  // Gedachte Note ändert nur die Vorschau
  await page.getByTestId('whatif-1').click();
  await expect(page.getByTestId('whatif-average')).toHaveText('2,50 → 2,00');
  await expect(page.getByTestId('grade-detail-average')).toHaveText('2,50');

  // Schriftlich 80 %, mündlich 20 %
  await page.getByTestId('grade-subject-settings').click();
  await page.getByTestId('grade-weights-toggle').click();
  await page.getByTestId('grade-weights-written').fill('80');
  await page.getByTestId('grade-weights-oral').fill('20');
  await page.getByTestId('grade-weights-other').fill('0');
  await page.getByTestId('grade-subject-save').click();
  await expect(page.getByTestId('grade-detail-average')).toHaveText('2,20');

  // Bearbeiten und löschen
  await page.getByTestId('grade-item').filter({ hasText: 'Mündlich' }).click();
  await page.getByTestId('grade-delete').click();
  await expect(page.getByTestId('grade-item')).toHaveCount(1);
  await page.getByTestId('grade-back').click();
  await expect(card(page, name)).toContainText('2,00');

  // Punkte statt Noten: Eine 2 sind 11 Punkte
  await page.getByTestId('grades-menu').click();
  await page.getByTestId('grades-switch-scale').click();
  await expect(card(page, name)).toContainText('11,00');
  await page.getByTestId('grades-menu').click();
  await page.getByTestId('grades-switch-scale').click();
  await expect(card(page, name)).toContainText('2,00');
});

test('Abi-Rechner schätzt aus Kursen und Prüfungen und merkt sich alles', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/grades?tab=abi`);
  await page.getByTestId('abi-add-course').click();
  const course = page.getByTestId('abi-course').last();
  await course.getByRole('textbox').first().fill(`Physik ${RUN}`);
  for (const n of [1, 2, 3, 4]) await course.getByTestId(`abi-points-${n}`).fill('10');
  const others = await page.getByTestId('abi-course').count();
  for (let i = 0; i < others - 1; i++) {
    for (const n of [1, 2, 3, 4])
      await page.getByTestId('abi-course').nth(i).getByTestId(`abi-points-${n}`).fill('10');
  }
  for (const n of [1, 2, 3, 4, 5]) await page.getByTestId(`abi-exam-${n}`).fill('10');
  // Überall 10 Punkte: 400 + 200, das ist eine 2,3
  await expect(page.getByTestId('abi-points')).toHaveText('600 von 900 Punkten');
  await expect(page.getByTestId('abi-grade')).toHaveText('2,3');
  await course.getByTestId('abi-use-1').click();
  await expect(page.getByTestId('abi-count')).toHaveText(`${others * 4 - 1} eingebracht`);
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/grades') && r.request().method() === 'PATCH' && r.ok(),
  );
  await page.getByTestId('abi-exam-1').fill('15');
  await saved;
  await page.reload();
  await expect(page.getByTestId('abi-exam-1')).toHaveValue('15');
  await expect(page.getByTestId('abi-points')).toHaveText('620 von 900 Punkten');
});

test('Handy: Übersicht, Fach und Abi-Rechner passen auf 390 px', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const ws = await loginOwner(page);
  for (const tab of ['', '?tab=abi']) {
    await page.goto(`/w/${ws}/tools/grades${tab}`);
    await expect(page.getByTestId(tab ? 'abi' : 'grades-hero')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  }
  await context.close();
});
