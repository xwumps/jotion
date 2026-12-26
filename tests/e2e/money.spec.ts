import { expect, test, type Page } from '@playwright/test';

/** Geld: Zeile verstehen, Konten, Budget, Wiederkehrendes, Sparziel, offene Beträge, Kontoauszug */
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

/** Öffnet die App und richtet sie beim ersten Mal ein */
async function openMoney(page: Page, ws: string, tab = '') {
  await page.goto(`/w/${ws}/tools/money${tab && `?tab=${tab}`}`);
  const setup = page.getByTestId('money-setup');
  await expect(setup.or(page.getByTestId('money-new'))).toBeVisible();
  if (!(await setup.isVisible())) return;
  await page.getByTestId('money-setup-cash').fill('20');
  await page.getByTestId('money-setup-bank').fill('1.250,50');
  await page.getByTestId('money-setup-save').click();
  await expect(page.getByTestId('money-new')).toBeVisible();
}
const account = (page: Page, name: string) =>
  page.locator(`[data-testid="money-account-card"][data-name="${name}"]`);
const entry = (page: Page, text: string) =>
  page.getByTestId('money-entry').filter({ hasText: text });
/** "1.234,50 €" in Cent */
const cents = async (page: Page, name: string) =>
  Number((await account(page, name).innerText()).replace(/[^\d,-]/g, '').replace(',', ''));

test('Eine Zeile genügt: Ausgabe, Einnahme, Umbuchung und Rückgängig', async ({ page }) => {
  const ws = await loginOwner(page);
  await openMoney(page, ws);
  const line = page.getByTestId('money-line');
  const cash = await cents(page, 'Bargeld');

  await line.fill(`Döner${RUN} 7,50 essen heute bar`);
  await expect(page.getByTestId('money-preview-amount')).toHaveText('-7,50 €');
  await expect(page.getByTestId('money-preview-category')).toHaveValue(/.+/);
  await line.press('Enter');
  await expect(entry(page, `Döner${RUN}`)).toContainText('Essen');
  await expect.poll(() => cents(page, 'Bargeld')).toBe(cash - 750);
  await expect(line).toHaveValue('');

  // Beim nächsten Mal weiß Jotion die Kategorie; ein Plus ist eine Einnahme
  await line.fill(`Döner${RUN} 8`);
  await expect(page.getByTestId('money-preview-category').locator('option:checked')).toContainText(
    'Essen',
  );
  await line.fill('+50 Oma bar');
  await expect(page.getByTestId('money-preview-amount')).toHaveText('+50,00 €');
  await line.press('Enter');
  await expect.poll(() => cents(page, 'Bargeld')).toBe(cash + 4250);
  await page.getByRole('button', { name: 'Rückgängig' }).first().click();
  // Unter dem Mauszeiger bleiben Meldungen stehen und verdecken die Buchungen darunter
  await page.mouse.move(0, 0);
  await expect.poll(() => cents(page, 'Bargeld')).toBe(cash - 750);

  const saved = await cents(page, 'Sparschwein');
  await line.fill('5 Bargeld an Sparschwein');
  await line.press('Enter');
  await expect.poll(() => cents(page, 'Sparschwein')).toBe(saved + 500);

  // Bearbeiten und löschen
  await entry(page, `Döner${RUN}`).click();
  await page.getByTestId('money-amount').fill('9');
  await page.getByTestId('money-save').click();
  await expect(entry(page, `Döner${RUN}`)).toContainText('-9,00 €');
  await entry(page, `Döner${RUN}`).click();
  await page.getByTestId('money-delete').click();
  await expect(entry(page, `Döner${RUN}`)).toHaveCount(0);
});

test('Budget, Wiederkehrendes und Auswertung', async ({ page }) => {
  const ws = await loginOwner(page);
  await openMoney(page, ws, 'plan');
  await page
    .locator('[data-testid="money-category"][data-name="Freizeit"]')
    .or(page.locator('[data-testid="money-budget-row"][data-name="Freizeit"]'))
    .click();
  await page.getByTestId('money-budget').fill('40');
  await page.getByTestId('money-item-save').click();
  const row = page.locator('[data-testid="money-budget-row"][data-name="Freizeit"]');
  await expect(row).toContainText('pro Tag');

  // Taschengeld, ab heute jeden Monat: sofort gebucht, auch nach dem Neuladen nur einmal
  await page.getByTestId('money-new-recurring').click();
  await page.getByTestId('money-recurring-kind-income').click();
  await page.getByTestId('money-item-name').fill(`Taschengeld ${RUN}`);
  await page.getByTestId('money-item-amount').fill('30');
  await page.getByTestId('money-item-save').click();
  const rule = page.locator(`[data-testid="money-recurring-row"][data-name="Taschengeld ${RUN}"]`);
  await expect(rule).toContainText('Jeden Monat');
  await expect(page.getByTestId('money-fixed-income')).toContainText('im Jahr');
  await page.goto(`/w/${ws}/tools/money`);
  await expect(entry(page, `Taschengeld ${RUN}`)).toHaveCount(1);
  await page.reload();
  await expect(entry(page, `Taschengeld ${RUN}`)).toHaveCount(1);

  await page.getByTestId('money-line').fill(`Kino${RUN} 12 #freizeit`);
  await page.getByTestId('money-line').press('Enter');
  await expect(entry(page, `Kino${RUN}`)).toBeVisible();
  await expect(page.getByTestId('money-left')).toBeVisible();
  await page.getByTestId('money-tab-stats').click();
  await expect(page.getByTestId('money-categories')).toContainText('Freizeit');
  await expect(page.getByTestId('money-largest')).toContainText(`Kino${RUN}`);
  await page.getByTestId('money-span-year').click();
  await expect(page.getByTestId('money-year')).toBeVisible();

  // Übersicht der Apps zeigt, was noch übrig ist
  await page.goto(`/w/${ws}/tools`);
  await expect(page.getByTestId('tool-card-money')).toContainText(/in diesem Monat|Budget/);
});

test('Sparziel mit Rate und offene Beträge', async ({ page }) => {
  const ws = await loginOwner(page);
  await openMoney(page, ws, 'save');
  await page.getByTestId('money-new-goal').click();
  await page.getByTestId('money-item-name').fill(`Fahrrad ${RUN}`);
  await page.getByTestId('money-target').fill('300');
  await page.getByTestId('money-monthly').fill('25');
  await page.getByTestId('money-item-save').click();
  const goal = page.locator(`[data-testid="money-goal"][data-name="Fahrrad ${RUN}"]`);
  await expect(goal.getByTestId('money-goal-when')).toContainText('Mit 25,00 € pro Monat am');
  await goal.getByTestId('money-goal-pay').click();
  await page.getByTestId('money-item-amount').fill('75');
  await page.getByTestId('money-item-save').click();
  await expect(goal).toContainText('25 %');

  const friend = `Leo${RUN}`;
  await page.goto(`/w/${ws}/tools/money`);
  await page.getByTestId('money-line').fill(`${friend} schuldet mir 5 € für Pizza`);
  await expect(page.getByTestId('money-preview-debt')).toContainText(friend);
  await page.getByTestId('money-line').press('Enter');
  await expect(page.getByTestId('money-line')).toHaveValue('');
  await page.getByTestId('money-tab-save').click();
  const person = page.locator(`[data-testid="money-person"][data-name="${friend}"]`);
  await expect(person.getByTestId('money-person-total')).toHaveText('schuldet dir 5,00 €');
  await person.getByTestId('money-settle').click();
  await expect(person.getByTestId('money-person-total')).toHaveText('quitt');
});

test('Kontoauszug einlesen, Dubletten erkennen und alles ausgeben', async ({ page }) => {
  const ws = await loginOwner(page);
  await openMoney(page, ws);
  const now = new Date();
  const day = `01.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
  const file = {
    name: 'umsaetze.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      `Kontostand;1.250,50 €\n\nBuchungstag;Empfänger;Verwendungszweck;Betrag\n${day};REWE ${RUN};Einkauf;"-23,45"\n${day};Bücherei ${RUN};Gebühr;-2,00\n`,
      // Wie von vielen Banken: nicht UTF-8
      'latin1',
    ),
  };
  const open = async () => {
    await page.getByTestId('money-menu').click();
    await page.getByTestId('money-import-open').click();
    await page.getByTestId('money-import-file').setInputFiles(file);
  };
  await open();
  await expect(page.getByTestId('money-import-row')).toHaveCount(2);
  await expect(page.getByTestId('money-import-row').first()).toContainText('Einkauf');
  await page.getByTestId('money-import-save').click();
  await expect(entry(page, `REWE ${RUN}`)).toContainText('-23,45 €');
  await expect(entry(page, `Bücherei ${RUN}`)).toHaveCount(1);

  await open();
  await expect(
    page.locator('[data-testid="money-import-row"][data-state="duplicate"]'),
  ).toHaveCount(2);
  await expect(page.getByTestId('money-import-save')).toBeDisabled();
  await page.keyboard.press('Escape');

  await page.getByTestId('money-menu').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('money-export').click();
  expect((await download).suggestedFilename()).toBe('jotion-geld.csv');
});

test('Handy: Ziffernfeld, und alle Ansichten passen auf 390 px', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const ws = await loginOwner(page);
  await openMoney(page, ws);
  await page.getByTestId('money-new').tap();
  for (const k of ['4', 'comma', '2', '0']) await page.getByTestId(`money-key-${k}`).tap();
  await expect(page.getByTestId('money-pad-amount')).toHaveText('-4,20 €');
  await page.locator('[data-testid="money-category-pick"][data-name="Essen"]').tap();
  await page.getByTestId('money-save').tap();
  await expect(page.getByTestId('money-entry-dialog')).toHaveCount(0);
  await expect(entry(page, '-4,20 €').first()).toContainText('Essen');
  for (const tab of ['overview', 'plan', 'save', 'stats']) {
    await page.getByTestId(`money-tab-${tab}`).tap();
    await expect(page.getByTestId(`money-tab-${tab}`)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  }
  await context.close();
});
