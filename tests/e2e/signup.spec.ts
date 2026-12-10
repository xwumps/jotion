import { expect, test, type Page } from '@playwright/test';

/** 1.2: Registrierung ohne Einladung, Freischaltung im Admin-Bereich, eigener Workspace. */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36).slice(-5);
const NEW = {
  name: `Nora ${RUN}`,
  email: `nora-${RUN}@example.com`,
  password: 'noch-ein-passwort',
};

test.describe.configure({ mode: 'serial' });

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

test('Registrieren, freischalten lassen, eigener Workspace', async ({ browser }) => {
  // Sicherstellen, dass Jotion eingerichtet ist
  const ownerPage = await browser.newPage({ locale: 'de-DE' });
  await loginOwner(ownerPage);

  const guest = await browser.newPage({ locale: 'de-DE' });
  await guest.goto('/login');
  await guest.getByTestId('signup-link').click();
  await guest.waitForURL(/\/signup$/);
  await guest.getByLabel('Name', { exact: true }).fill(NEW.name);
  await guest.getByLabel('E-Mail').fill(NEW.email);
  await guest.getByLabel('Passwort').fill(NEW.password);
  await guest.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(guest.getByTestId('signup-pending')).toBeVisible();

  // Anmelden geht noch nicht
  await guest.goto('/login');
  await guest.getByLabel('E-Mail').fill(NEW.email);
  await guest.getByLabel('Passwort').fill(NEW.password);
  await guest.getByRole('button', { name: 'Anmelden' }).click();
  await expect(guest.getByText('noch nicht freigeschaltet')).toBeVisible();

  // Admin sieht den Zähler und schaltet frei
  await ownerPage.reload();
  await expect(ownerPage.getByTestId('nav-settings-badge')).toBeVisible();
  await ownerPage.getByTestId('workspace-switcher').click();
  await ownerPage.getByTestId('nav-settings').click();
  await ownerPage.waitForURL(/\/settings\/server$/);
  const row = ownerPage.locator(`[data-testid="admin-user"][data-email="${NEW.email}"]`);
  await expect(row).toContainText('Wartet auf Freischaltung');
  await row.getByTestId('admin-user-approve').click();
  await expect(row.getByTestId('admin-user-approve')).toHaveCount(0);
  await expect(row).toContainText('1 Workspace');

  // Jetzt klappt die Anmeldung, mit eigenem Workspace
  await guest.getByRole('button', { name: 'Anmelden' }).click();
  await guest.waitForURL(/\/w\/[0-9a-f-]+$/);
  await expect(guest.getByTestId('workspace-switcher')).toContainText(`Workspace von ${NEW.name}`);
  await guest.close();
  await ownerPage.close();
});
