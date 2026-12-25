import { expect, test, type Page } from '@playwright/test';

/** Seite präsentieren (Folien, Notizfenster) sowie Suchen und Ersetzen */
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

async function createPage(p: Page, ws: string, title: string): Promise<string> {
  const res = await p.request.post(`/api/workspaces/${ws}/pages`, {
    headers: { origin: new URL(p.url()).origin },
    data: { title },
  });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

test('Seite präsentieren: Folien, Tasten und Notizfenster', async ({ page, context }) => {
  const ws = await loginOwner(page);
  const id = await createPage(page, ws, `Referat ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('# Einleitung\nErster Punkt\n# Schluss\nDanke\n> Notizen');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Kurz warten');
  await expect(page.locator('.ProseMirror')).toContainText('Kurz warten');
  await expect(page.getByTestId('save-status')).toHaveText('Gespeichert');

  await page.keyboard.press('Control+Alt+KeyP');
  await page.waitForURL(`**/present/${id}`);
  const nr = page.getByTestId('slide-number');
  await expect(nr).toHaveText('1 / 3');
  await expect(page.getByTestId('slide-title')).toHaveText(`Referat ${RUN}`);
  await page.keyboard.press('ArrowRight');
  await expect(nr).toHaveText('2 / 3');
  await expect(page.getByTestId('slide-stage')).toContainText('Erster Punkt');

  // Das Notizfenster übernimmt die Folie und steuert die Präsentation
  const notes = await context.newPage();
  await notes.goto(`/present/${id}?notes=1`);
  await expect(notes.getByTestId('present-notes-view')).toContainText('Danach: Schluss');
  await notes.getByTestId('notes-next').click();
  await expect(notes.getByTestId('present-notes-text')).toContainText('Kurz warten');
  await expect(nr).toHaveText('3 / 3');
  await expect(page.getByTestId('slide-stage')).toContainText('Danke');
  await expect(page.getByTestId('slide-stage')).not.toContainText('Kurz warten');
  await notes.close();

  await page.keyboard.press('Home');
  await expect(nr).toHaveText('1 / 3');
  await page.keyboard.press('Escape');
  await page.waitForURL(`**/w/${ws}/p/${id}`);
});

test('Suchen und Ersetzen auf der Seite', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await createPage(page, ws, `Ersetzen ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.ProseMirror');
  await editor.click();
  await page.keyboard.type('Haus und haus\nEin **Haus**. Ende');
  await expect(editor.locator('strong')).toHaveText('Haus');
  await page.keyboard.press('Control+h');
  await page.getByTestId('find-input').fill('Haus');
  const count = page.getByTestId('find-count');
  await expect(count).toHaveText('1/3');
  await expect(editor.locator('.jt-find')).toHaveCount(3);
  await page.getByTestId('find-input').press('Enter');
  await expect(count).toHaveText('2/3');
  await page.getByTestId('find-case').click();
  await expect(count).toHaveText('1/2');
  await page.getByTestId('replace-input').fill('Baum');
  await page.getByTestId('replace-one').click();
  await expect(count).toHaveText('1/1');
  await page.getByTestId('replace-all').click();
  await expect(count).toHaveText('0/0');
  await expect(editor.locator('p').first()).toHaveText('Baum und haus');
  // Formatierung bleibt erhalten
  await expect(editor.locator('strong')).toHaveText('Baum');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('find-bar')).toHaveCount(0);
  await expect(editor.locator('.jt-find')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(editor.locator('strong')).toHaveText('Haus');
});
