import { expect, test, type Page } from '@playwright/test';

/** 1.2: Workspace löschen (Papierkorb) und wiederherstellen. */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36).slice(-5);
const NAME = `Wegwerf ${RUN}`;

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

test('Workspace löschen und wiederherstellen', async ({ page }) => {
  await loginOwner(page);
  const created = await page.request.post('/api/workspaces', { data: { name: NAME } });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };

  await page.goto(`/w/${id}/settings/workspace`);
  await page.getByTestId('workspace-delete').click();
  const confirm = page.getByTestId('workspace-delete-confirm');
  await expect(confirm).toBeDisabled();
  await page.getByTestId('workspace-delete-name').fill(NAME);
  await confirm.click();
  // Wechsel in einen anderen Workspace
  await page.waitForURL((u) => /\/w\/[0-9a-f-]+/.test(u.pathname) && !u.pathname.includes(id));
  expect((await page.request.get(`/api/workspaces/${id}`)).status()).toBe(404);

  const ws = new URL(page.url()).pathname.split('/')[2];
  await page.goto(`/w/${ws}/settings/account`);
  const row = page.getByTestId('deleted-workspace').filter({ hasText: NAME });
  await expect(row).toBeVisible();
  await row.getByTestId('workspace-restore').click();
  await page.waitForURL(new RegExp(`/w/${id}`));
  expect((await page.request.get(`/api/workspaces/${id}`)).status()).toBe(200);
});
