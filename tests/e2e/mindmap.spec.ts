import { expect, test, type Page } from '@playwright/test';

/** Seite als Mindmap: Äste, Zuklappen, Bild speichern, Sprung zur Stelle */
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

test('Mindmap aus einer Seite: zuklappen, speichern, zur Stelle springen', async ({ page }) => {
  const ws = await loginOwner(page);
  const id = await createPage(page, ws, `Fotosynthese ${RUN}`);
  await page.goto(`/w/${ws}/p/${id}`);
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('# Licht\nNur Text\n- Blatt\nWasser\n\n# Dunkel\n- Zucker');
  await expect(page.locator('.ProseMirror')).toContainText('Zucker');
  await expect(page.getByTestId('save-status')).toHaveText('Gespeichert');

  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByTestId('page-mindmap').click();
  await page.waitForURL(`**/mindmap/${id}`);
  const node = (text: string) => page.locator(`[data-testid="mindmap-node"][data-text="${text}"]`);
  await expect(page.getByTestId('mindmap-node')).toHaveCount(6);
  await expect(node('Nur Text')).toHaveCount(0);

  await node('Licht').getByTestId('mindmap-toggle').click();
  await expect(node('Blatt')).toHaveCount(0);
  await expect(node('Zucker')).toHaveCount(1);
  await page.getByTestId('mindmap-fold-all').click();
  await expect(node('Blatt')).toHaveCount(1);
  await page.getByTestId('mindmap-texts').click();
  await expect(node('Nur Text')).toHaveCount(1);

  const download = page.waitForEvent('download');
  await page.getByTestId('mindmap-save').click();
  expect((await download).suggestedFilename()).toBe(`Fotosynthese ${RUN}.png`);

  await node('Zucker').click();
  await page.waitForURL(new RegExp(`${id}#.+`));
  await expect(page.locator('.ProseMirror')).toContainText('Zucker');
});
