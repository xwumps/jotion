import { expect, test, type Page } from '@playwright/test';

/** Kontakte: anlegen, Geburtstag in Kalender und "Mein Tag", Ideen, Seite, vCard, Handy */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);
const csrf = { 'x-requested-with': 'jotion' };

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
const row = (p: Page, name: string) =>
  p.locator(`[data-testid="contact-row"][data-name="${name}"]`);
/** Heute aus Sicht des Browsers */
const today = (p: Page) =>
  p.evaluate(() => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()] as const;
  });

test('Kontakt mit Geburtstag heute: Kalender, Mein Tag, Suche und Einzelheiten', async ({
  page,
}) => {
  const ws = await loginOwner(page);
  const name = `Kim ${RUN}`;
  const [year, month, day] = await today(page);
  // Am 29. Februar gäbe es das Geburtsjahr sonst nicht
  const born = month === 2 && day === 29 ? year - 12 : year - 16;
  await page.goto(`/w/${ws}/tools/contacts`);
  await page.getByTestId('contacts-add').click();
  await page.getByTestId('contact-name').fill(name);
  await page.getByTestId('contact-day').fill(String(day));
  await page.getByTestId('contact-month').selectOption(String(month).padStart(2, '0'));
  await page.getByTestId('contact-year').fill(String(born));
  await page.getByTestId('contact-phones-0').fill('+49 171 1234567');
  await page.getByTestId('contact-group').fill('Schule');
  await page.getByTestId('contact-save').click();

  await expect(page.getByTestId('contact-title')).toHaveText(name);
  await expect(page.getByTestId('contact-birthday')).toContainText(`Wird heute ${year - born}`);
  await expect(page.getByTestId('contact-call')).toHaveAttribute('href', 'tel:+491711234567');
  await expect(row(page, name)).toContainText('Geburtstag heute');

  await page.getByTestId('contact-gift-input').fill('Kinogutschein');
  await page.getByTestId('contact-gift-input').press('Enter');
  await page.getByTestId('contact-gift').getByRole('checkbox').click();
  await page.getByTestId('contact-note').fill('Mag Lakritz');
  await page.getByTestId('contact-remind').selectOption('4');
  await page.getByTestId('contact-talked').click();
  await expect(page.getByTestId('contact-wait')).toContainText('in 28 Tagen');
  // Alles gespeichert: nach dem Neuladen steht es noch da
  await expect
    .poll(async () => {
      const list = await (await page.request.get(`/api/workspaces/${ws}/contacts`)).json();
      const c = (list as { name: string; note: string; lastContact: string | null }[]).find(
        (x) => x.name === name,
      )!;
      return c.note && !!c.lastContact;
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByTestId('contact-note')).toHaveValue('Mag Lakritz');
  await expect(page.getByTestId('contact-gift').getByRole('checkbox')).toBeChecked();

  await page.getByTestId('contact-page-link').click();
  await page.getByTestId('contact-page-make').click();
  await expect(page.getByTestId('contact-page')).toContainText(name);

  await page.goto(`/w/${ws}/tools/today`);
  await expect(page.getByTestId('today-birthday').filter({ hasText: name })).toContainText(
    `wird ${year - born}`,
  );
  await page.goto(`/w/${ws}/tools/calendar`);
  // Der Monat klappt volle Tage ein, die Liste zeigt immer alles
  await page.getByTestId('cal-view-list').click();
  const entry = page.locator(`[data-testid="cal-entry"][data-title="${name} wird ${year - born}"]`);
  await expect(entry).toBeVisible();
  const source = page.locator('[data-testid="cal-source-toggle"][data-title="Geburtstage"]');
  await source.click();
  await expect(entry).toHaveCount(0);
  await source.click();
  await entry.click();
  await page.waitForURL(/\/tools\/contacts\?contact=/);
  await expect(page.getByTestId('contact-title')).toHaveText(name);

  await page.goto(`/w/${ws}`);
  await page.getByTestId('nav-search').click();
  await page.getByTestId('quick-search-input').fill(`Kim ${RUN}`);
  await page.getByTestId(/quick-command-contacts-/).click();
  await page.waitForURL(/\/tools\/contacts\?contact=/);

  await page.getByTestId('contact-menu').click();
  await page.getByTestId('contact-delete').click();
  await page.getByTestId('contact-delete-confirm').click();
  await expect(row(page, name)).toHaveCount(0);
});

test('Mal wieder melden, Schnellanlage und vCard hin und zurück', async ({ page }) => {
  const ws = await loginOwner(page);
  const known = `Mia ${RUN}`;
  const made = await page.request.post(`/api/workspaces/${ws}/contacts`, {
    data: { name: known, lastContact: '2020-01-01', remindWeeks: 2 },
    headers: csrf,
  });
  expect(made.status()).toBe(201);
  await page.goto(`/w/${ws}/tools/contacts`);
  const due = page.locator(`[data-testid="contacts-touch-item"][data-name="${known}"]`);
  await expect(due).toBeVisible();
  await page.locator('li').filter({ has: due }).getByTestId('contacts-talked').click();
  await expect(due).toHaveCount(0);

  const quick = `Zoe ${RUN}`;
  await page.getByTestId('contacts-search').fill(quick);
  await page.getByTestId('contacts-quick-add').click();
  await expect(page.getByTestId('contact-title')).toHaveText(quick);

  const fresh = `Jörg ${RUN}`;
  await page.getByTestId('contacts-menu').click();
  await page.getByTestId('contacts-import-open').click();
  await page.getByTestId('contacts-import-file').setInputFiles({
    name: 'kontakte.vcf',
    mimeType: 'text/vcard',
    buffer: Buffer.from(
      [known, fresh]
        .map((n) => `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:${n}\r\nBDAY:--0229\r\nEND:VCARD\r\n`)
        .join(''),
    ),
  });
  const item = (n: string) =>
    page.locator(`[data-testid="contacts-import-entry"][data-name="${n}"]`);
  await expect(item(known)).not.toBeChecked();
  await expect(item(fresh)).toBeChecked();
  await expect(page.getByTestId('contacts-import-list')).toContainText(`Gibt es schon: ${known}`);
  await page.getByTestId('contacts-import-save').click();
  await expect(row(page, fresh)).toBeVisible();
  await expect(row(page, known)).toHaveCount(1);

  await page.getByTestId('contacts-menu').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('contacts-export').click();
  expect((await download).suggestedFilename()).toBe('jotion.vcf');
});

test.describe('Handy', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });

  test('Liste, Person und zurück', async ({ page }) => {
    const ws = await loginOwner(page);
    const name = `Özlem ${RUN}`;
    const made = await page.request.post(`/api/workspaces/${ws}/contacts`, {
      data: { name },
      headers: csrf,
    });
    expect(made.status()).toBe(201);
    await page.goto(`/w/${ws}/tools/contacts`);
    await expect(page.getByTestId('contact')).toHaveCount(0);
    await page.getByTestId('contacts-search').fill('ozlem');
    await row(page, name).tap();
    await expect(page.getByTestId('contact-title')).toHaveText(name);
    await expect(row(page, name)).toHaveCount(0);
    await page.goBack();
    await expect(row(page, name)).toBeVisible();
  });
});
