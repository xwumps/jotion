import { expect, test, type Page } from '@playwright/test';

/** 1.3.3: Dialog „Neue Seite“ und Icon-Auswahl mit Suche und Material Design Icons. */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

test.use({ locale: 'de-DE' });

async function login(p: Page): Promise<string> {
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
  await p.waitForURL(/\/w\/[0-9a-f-]+/);
  return new URL(p.url()).pathname.split('/')[2]!;
}

const idFromUrl = (p: Page) => new URL(p.url()).pathname.split('/').at(-1)!;
const suffix = () => Date.now().toString(36).slice(-5);

test('Neue Seite: Datenquelle, Vorlage, leere Seite per Enter und Bereich', async ({ page }) => {
  const ws = await login(page);
  const name = `Quelle ${suffix()}`;
  const created = await page.request.post(`/api/workspaces/${ws}/databases`, {
    data: { title: name, scope: 'TEAM' },
  });
  expect(created.ok()).toBe(true);
  const source = (await created.json()) as { id: string };

  // Bestehende Datenquelle: Suche filtert, Enter nimmt den ersten Treffer
  const dialog = page.getByTestId('new-page-dialog');
  await page.getByTestId('nav-new-page').click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('new-page-search')).toBeFocused();
  await expect(dialog.getByTestId('new-page-blank')).toBeVisible();
  await expect(dialog.getByTestId('new-page-database')).toBeVisible();
  await page.getByTestId('new-page-search').fill(name);
  await expect(dialog.getByTestId('new-page-source')).toHaveCount(1);
  await expect(dialog.getByTestId('new-page-source')).toHaveAttribute('data-title', name);
  const before = page.url();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.url()).not.toBe(before);
  const linked = (await (await page.request.get(`/api/databases/${idFromUrl(page)}`)).json()) as {
    source: { id: string } | null;
    scope: string;
  };
  expect(linked.source?.id).toBe(source.id);
  expect(linked.scope).toBe('PRIVATE');

  // Vorlage im Bereich Team
  await page.getByTestId('nav-new-page').click();
  await page.getByTestId('new-page-scope').click();
  await page.getByRole('menuitem', { name: 'Geteilt' }).click();
  await expect(page.getByTestId('new-page-scope')).toContainText('Geteilt');
  // Viele Vorlagen: zuerst sechs, der Rest über "Alle anzeigen"
  await expect(dialog.getByTestId('new-page-template')).toHaveCount(6);
  await dialog.getByTestId('new-page-all-templates').click();
  await expect(
    dialog.locator('[data-testid="new-page-template"][data-title="OKRs"]'),
  ).toBeVisible();
  await dialog.locator('[data-testid="new-page-template"][data-title="Aufgaben"]').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('page-title')).toHaveValue('Aufgaben');
  const tpl = (await (await page.request.get(`/api/pages/${idFromUrl(page)}`)).json()) as {
    scope: string;
  };
  expect(tpl.scope).toBe('TEAM');

  // Kein Treffer: Enter legt eine leere Seite mit dem Suchtext als Titel an (Bereich gemerkt)
  const title = `Notiz ${suffix()} ohne Treffer`;
  await page.getByTestId('nav-new-page').click();
  await expect(page.getByTestId('new-page-scope')).toContainText('Geteilt');
  await page.getByTestId('new-page-search').fill(title);
  await expect(dialog.getByText(`Enter legt die Seite „${title}“ an`)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('page-title')).toHaveValue(title);

  // Escape schließt ohne anzulegen
  await page.getByTestId('nav-new-page').click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('Icon-Auswahl: Emoji-Suche, MDI-Icon in Farbe, deutsche Suche, zuletzt verwendet', async ({
  page,
}) => {
  const ws = await login(page);
  const res = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Icons ${suffix()}`, scope: 'PRIVATE' },
  });
  const { id } = (await res.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);

  const picker = page.getByTestId('icon-picker');
  const open = async () => {
    await page.getByTestId('page-title').hover();
    const add = page.getByRole('button', { name: 'Icon hinzufügen' });
    if (await add.isVisible()) await add.click();
    else await page.getByTestId('page-icon').click();
    await expect(picker).toBeVisible();
  };

  // Emoji-Suche auf Deutsch
  await open();
  await expect(page.getByTestId('icon-search')).toBeFocused();
  await page.getByTestId('icon-search').fill('rakete');
  await picker.getByRole('button', { name: 'Rakete', exact: true }).click();
  await expect(page.getByTestId('page-icon')).toContainText('🚀');

  // MDI-Icon in Blau
  await open();
  await page.getByTestId('icon-tab-icons').click();
  await page.getByTestId('icon-color-blue').click();
  await page.getByTestId('icon-search').fill('rocket launch');
  await picker.getByRole('button', { name: 'rocket-launch', exact: true }).click();
  await expect(picker).toBeHidden();
  const icon = page.getByTestId('page-icon').locator('svg[data-icon="rocket-launch"]');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveCSS('color', 'rgb(51, 126, 169)');
  const saved = (await (await page.request.get(`/api/pages/${id}`)).json()) as {
    icon: { type: string; name: string; color: string };
  };
  expect(saved.icon).toMatchObject({ type: 'icon', name: 'rocket-launch', color: 'blue' });

  // Deutsche Suche findet englisch benannte Icons; zuletzt verwendet steht oben
  await open();
  await page.getByTestId('icon-tab-icons').click();
  await expect(picker.getByText('Zuletzt verwendet')).toBeVisible();
  await page.getByTestId('icon-search').fill('haus');
  await expect(picker.getByRole('button', { name: 'home', exact: true })).toBeVisible();
  await page.getByTestId('icon-search').fill('xyzxyz');
  await expect(picker.getByText('Nichts gefunden')).toBeVisible();

  // Entfernen
  await picker.getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByTestId('page-icon')).toHaveCount(0);

  // Sidebar zeigt das Icon nach erneuter Auswahl
  await open();
  await page.getByTestId('icon-tab-icons').click();
  await picker.getByRole('button', { name: 'rocket-launch' }).first().click();
  await expect(
    page.locator('[data-testid="tree-item"] svg[data-icon="rocket-launch"]').first(),
  ).toBeVisible();
});

test('Emojis im Text: ":" plus Name schlägt Emojis vor, Uhrzeiten nicht', async ({ page }) => {
  const ws = await login(page);
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Emojis ${suffix()}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.getByTestId('editor');
  await editor.click();
  await page.keyboard.type('Treffen um 10:30 ');
  await expect(page.getByTestId('emoji-menu')).toHaveCount(0);
  await page.keyboard.type('Start :rak');
  await expect(page.getByTestId('emoji-option').first()).toContainText('Rakete');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('emoji-menu')).toHaveCount(0);
  await expect(editor).toContainText('Treffen um 10:30 Start 🚀');
});

test('Seitenleiste: Plus und „Neu hinzufügen“ öffnen den Dialog mit Bereich bzw. Elternseite', async ({
  page,
}) => {
  const ws = await login(page);
  const dialog = page.getByTestId('new-page-dialog');
  const team = page.getByTestId('section-TEAM');
  await expect(team.getByText('Geteilt').first()).toBeVisible();

  // „Neu hinzufügen“ unter den Seiten im Bereich Geteilt
  await team.getByTestId('section-add-new').click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('new-page-scope')).toContainText('Geteilt');
  const parentTitle = `Eltern ${suffix()}`;
  await page.getByTestId('new-page-search').fill(parentTitle);
  await dialog.getByTestId('new-page-blank').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('page-title')).toHaveValue(parentTitle);
  const parentId = idFromUrl(page);
  const parent = (await (await page.request.get(`/api/pages/${parentId}`)).json()) as {
    scope: string;
  };
  expect(parent.scope).toBe('TEAM');

  // Plus am Bereich Privat: Dialog mit Bereich Privat
  const priv = page.getByTestId('section-PRIVATE');
  await priv.hover();
  await priv.getByRole('button', { name: 'Seite in Privat hinzufügen' }).click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('new-page-scope')).toContainText('Privat');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Plus an einer Seite: Dialog mit Elternseite, Datenbank landet darunter
  const item = team.locator(`[data-testid="tree-item"][data-title="${parentTitle}"]`);
  await item.hover();
  await item.getByRole('button', { name: 'Unterseite hinzufügen' }).first().click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('new-page-parent')).toContainText(parentTitle);
  await expect(page.getByTestId('new-page-scope')).toHaveCount(0);
  await dialog.getByTestId('new-page-database').click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => idFromUrl(page)).not.toBe(parentId);
  const children = (await (await page.request.get(`/api/pages/${parentId}/children`)).json()) as {
    id: string;
  }[];
  expect(children.map((c) => c.id)).toContain(idFromUrl(page));
});

test('Popup: Klick außerhalb schließt nur, der Klick landet nicht im Feld darunter', async ({
  page,
}) => {
  const ws = await login(page);
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Außen ${suffix()}`, scope: 'PRIVATE', icon: { type: 'emoji', value: '🚀' } },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const title = page.getByTestId('page-title');
  await expect(title).toBeVisible();

  // Am Computer bekommt das Suchfeld direkt den Fokus
  await page.getByTestId('page-icon').click();
  await expect(page.getByTestId('icon-picker')).toBeVisible();
  await expect(page.getByTestId('icon-search')).toBeFocused();

  // Erster Klick auf den Titel schließt nur das Popup
  const box = (await title.boundingBox())!;
  await page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
  await expect(page.getByTestId('icon-picker')).toBeHidden();
  await expect(title).not.toBeFocused();
  // Erst der zweite Klick setzt den Cursor in den Titel
  await page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
  await expect(title).toBeFocused();
});
