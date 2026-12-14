import { expect, test, type Page } from '@playwright/test';

/** Server-Konten: Einladungslink ohne Workspace-Beitritt, Admin-Bestätigung, Konten löschen. */
const OWNER = { email: 'alex@example.com', password: 'ein-sicheres-passwort' };
const RUN = Date.now().toString(36).slice(-5);
const GUEST = {
  name: `Mira ${RUN}`,
  email: `mira-${RUN}@example.com`,
  password: 'mira-passwort-1',
};
const SELF = {
  name: `Jonas ${RUN}`,
  email: `jonas-${RUN}@example.com`,
  password: 'jonas-passwort-1',
};

test.describe.configure({ mode: 'serial' });

async function login(p: Page, email: string, password: string) {
  await p.goto('/');
  await p.waitForURL(/\/setup$|\/login|\/w\//);
  if (p.url().endsWith('/setup')) {
    await p.getByLabel('Name', { exact: true }).fill('Alex Beispiel');
    await p.getByLabel('E-Mail').fill(email);
    await p.getByLabel('Passwort').fill(password);
    await p.getByLabel('Name des Workspace').fill('Familie');
    await p.getByRole('button', { name: 'Jotion einrichten' }).click();
    await p.waitForURL(/\/w\/[0-9a-f-]+$/);
    return;
  }
  if (p.url().includes('/w/')) return;
  await p.getByLabel('E-Mail').fill(email);
  await p.getByLabel('Passwort').fill(password);
  await p.getByRole('button', { name: 'Anmelden' }).click();
  await p.waitForURL(/\/w\/[0-9a-f-]+$/);
}

async function openServer(p: Page) {
  await p.goto(p.url().replace(/\/w\/([0-9a-f-]+).*$/, '/w/$1/settings/server'));
  await expect(p.getByTestId('admin-settings')).toBeVisible();
}

async function createLink(p: Page, note: string) {
  await p.getByPlaceholder('z. B. für wen').fill(note);
  await p.getByTestId('server-invite-create').click();
  const link = (await p.getByTestId('server-invite-link').textContent())?.trim() ?? '';
  expect(link).toContain('/signup?code=');
  return new URL(link).pathname + new URL(link).search;
}

async function signupWith(p: Page, path: string, user: typeof GUEST) {
  await p.goto(path);
  await expect(p.getByText('eingeladen')).toBeVisible();
  await p.getByLabel('Name', { exact: true }).fill(user.name);
  await p.getByLabel('E-Mail').fill(user.email);
  await p.getByLabel('Passwort').fill(user.password);
  // 1.3.9: Name des eigenen Workspace wird bei der Registrierung abgefragt
  await p.getByTestId('signup-workspace-name').fill(`Urlaub ${user.name}`);
  await p.getByRole('button', { name: 'Konto erstellen' }).click();
  await p.waitForURL(/\/w\/[0-9a-f-]+$/);
  await expect(p.getByTestId('workspace-switcher')).toContainText(`Urlaub ${user.name}`);
}

test('Einladungslink: sofort freigeschaltet, eigener Workspace, Link danach verbraucht', async ({
  browser,
}) => {
  const admin = await browser.newPage({ locale: 'de-DE' });
  await login(admin, OWNER.email, OWNER.password);
  await openServer(admin);
  const path = await createLink(admin, `Mira ${RUN}`);
  await expect(admin.getByTestId('server-invite').filter({ hasText: `Mira ${RUN}` })).toBeVisible();

  const guest = await browser.newPage({ locale: 'de-DE' });
  await signupWith(guest, path, GUEST);

  // Der Link ist verbraucht
  const other = await browser.newPage({ locale: 'de-DE' });
  await other.goto(path);
  await expect(other.getByText('ungültig, abgelaufen oder schon benutzt')).toBeVisible();

  // Gast ist freigeschaltet und in keinem fremden Workspace
  await admin.reload();
  const row = admin.locator(`[data-testid="admin-user"][data-email="${GUEST.email}"]`);
  await expect(row).toContainText('1 Workspace');
  await expect(row.getByTestId('admin-user-approve')).toHaveCount(0);

  // Admin-Recht nur mit Bestätigung
  const sw = row.getByTestId('admin-user-admin');
  await sw.click();
  await expect(admin.getByRole('dialog')).toContainText('Zum Admin machen?');
  await admin.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(sw).not.toBeChecked();
  await sw.click();
  await admin.getByTestId('confirm-dialog-ok').click();
  await expect(sw).toBeChecked();
  await sw.click();
  await expect(admin.getByRole('dialog')).toContainText('Admin-Recht entziehen?');
  await admin.getByTestId('confirm-dialog-ok').click();
  await expect(sw).not.toBeChecked();

  // Admin löscht das Konto
  await row.getByTestId('admin-user-delete').click();
  await expect(admin.getByRole('dialog')).toContainText(GUEST.email);
  await admin.getByTestId('confirm-dialog-ok').click();
  await expect(row).toHaveCount(0);

  // Gast ist abgemeldet und kommt nicht mehr rein
  await guest.goto('/login');
  await guest.getByLabel('E-Mail').fill(GUEST.email);
  await guest.getByLabel('Passwort').fill(GUEST.password);
  await guest.getByRole('button', { name: 'Anmelden' }).click();
  await expect(guest).toHaveURL(/\/login/);
  await guest.close();
  await other.close();
  await admin.close();
});

test('Eigenes Konto löschen mit Name und Passwort', async ({ browser }) => {
  const admin = await browser.newPage({ locale: 'de-DE' });
  await login(admin, OWNER.email, OWNER.password);
  await openServer(admin);
  const path = await createLink(admin, `Jonas ${RUN}`);
  await admin.close();

  const p = await browser.newPage({ locale: 'de-DE' });
  await signupWith(p, path, SELF);
  await p.goto(p.url().replace(/\/w\/([0-9a-f-]+).*$/, '/w/$1/settings/account'));
  await p.getByTestId('account-delete').click();
  const confirm = p.getByTestId('account-delete-confirm');
  await expect(confirm).toBeDisabled();
  await p.getByTestId('account-delete-name').fill('Falscher Name');
  await p.getByTestId('account-delete-password').fill(SELF.password);
  await expect(confirm).toBeDisabled();
  await p.getByTestId('account-delete-name').fill(SELF.name);
  await confirm.click();
  await p.waitForURL(/\/login\?deleted=1$/);
  await expect(p.getByTestId('account-deleted')).toBeVisible();

  await p.getByLabel('E-Mail').fill(SELF.email);
  await p.getByLabel('Passwort').fill(SELF.password);
  await p.getByRole('button', { name: 'Anmelden' }).click();
  await expect(p.getByText(/falsch|ungültig/i)).toBeVisible();
  await p.close();
});
