import { expect, test, type Page } from '@playwright/test';

/** 1.2: Feedback aus Jotion senden und im Admin-Bereich als GitHub-Issue-Link sehen. */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const TEXT = `Die Suche soll Tippfehler verzeihen ${Date.now().toString(36).slice(-5)}`;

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

test('Feedback senden, im Admin-Bereich sehen und erledigen', async ({ page }) => {
  await loginOwner(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;

  await page.getByTestId('workspace-switcher').click();
  await page.getByTestId('nav-feedback').click();
  const dialog = page.getByTestId('feedback-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('feedback-submit')).toBeDisabled();
  await dialog.getByTestId('feedback-kind-SUGGESTION').click();
  await dialog.getByTestId('feedback-text').fill(TEXT);
  await page.getByTestId('feedback-submit').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Danke für dein Feedback!')).toBeVisible();

  // Admins sehen einen Zähler und das Feedback unter Server
  await page.reload();
  await expect(page.getByTestId('nav-settings-badge')).toBeVisible();
  await page.goto(`/w/${ws}/settings/server`);
  const item = page.getByTestId('admin-feedback-item').filter({ hasText: TEXT });
  await expect(item).toBeVisible();
  const href = (await item.getByTestId('admin-feedback-issue').getAttribute('href'))!;
  const url = new URL(href);
  expect(url.hostname).toBe('github.com');
  expect(url.pathname).toMatch(/^\/[\w.-]+\/[\w.-]+\/issues\/new$/);
  expect(url.searchParams.get('title')).toContain('[Vorschlag]');
  expect(url.searchParams.get('body')).toContain(TEXT);
  expect(href).not.toContain(encodeURIComponent(OWNER.email));
  expect(href).not.toContain('alex');
  expect(href).not.toContain(ws);

  await item.getByTestId('admin-feedback-done').click();
  await expect(item).toBeHidden();
});
