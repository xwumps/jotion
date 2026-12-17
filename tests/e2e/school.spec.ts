import { expect, test, type Page } from '@playwright/test';

/**
 * Schule: WebUntis-Verbindung in den Integrationen (ohne echten WebUntis-Server; Anmeldung und
 * Abgleich prüfen die API-Tests gegen einen Fake-Server).
 */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

test.describe.configure({ mode: 'serial' });

let page: Page;
let ws = '';

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1280, height: 900 },
  });
  await page.goto('/');
  await page.waitForURL(/\/setup$|\/login|\/w\//);
  if (page.url().endsWith('/setup')) {
    await page.getByLabel('Name', { exact: true }).fill(OWNER.name);
    await page.getByLabel('E-Mail').fill(OWNER.email);
    await page.getByLabel('Passwort').fill(OWNER.password);
    await page.getByLabel('Name des Workspace').fill('Familie');
    await page.getByRole('button', { name: 'Jotion einrichten' }).click();
  } else if (page.url().includes('/login')) {
    await page.getByLabel('E-Mail').fill(OWNER.email);
    await page.getByLabel('Passwort').fill(OWNER.password);
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await page.waitForURL(/\/w\/[0-9a-f-]+$/);
  ws = new URL(page.url()).pathname.split('/')[2]!;
});
test.afterAll(async () => {
  await page.close();
});

test('WebUntis: Felder und Hinweis bei Adresse ohne Schule', async () => {
  await page.goto(`/w/${ws}/settings/integrations`);
  await page.getByTestId('integration-add').click();
  await page.getByTestId('integration-type-webuntis').click();
  await expect(page.getByTestId('integration-test')).toBeDisabled();
  await page
    .getByTestId('integration-field-loginUrl')
    .fill('https://beispiel.webuntis.com/WebUntis/');
  await page.getByTestId('integration-field-username').fill('alex');
  await page.getByTestId('integration-field-password').fill('geheim');
  await page.getByTestId('integration-test').click();
  await expect(page.getByRole('alert')).toContainText('school=');
  await page.keyboard.press('Escape');
});
