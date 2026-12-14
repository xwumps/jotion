import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 3: erweiterte Inhalte im Browser. Läuft eigenständig oder nach app.spec.ts in derselben
 * Instanz: Ist die Ersteinrichtung noch offen, wird sie hier erledigt, sonst wird angemeldet.
 * Zugangsdaten deshalb identisch zu app.spec.ts.
 */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const shots = process.env.JOTION_SCREENSHOT_DIR;

test.describe.configure({ mode: 'serial' });

let page: Page;
let workspaceUrl = '';

const editor = () => page.getByTestId('editor');
const saveState = () => page.getByTestId('save-status');
const snap = async (name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

// 1x1-PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  page = await browser.newPage({ locale: 'de-DE' });
  await page.goto('/');
  await page.waitForURL(/\/(setup|login|w\/)/);
  await page.waitForLoadState('networkidle');
  // Erst nach der Hydrierung absenden (sonst schickt der Browser das Formular selbst ab)
  await page.waitForFunction(
    () => Object.keys(document.querySelector('form') ?? {}).some((k) => k.startsWith('__react')),
    undefined,
    { polling: 100, timeout: 30_000 },
  );
  if (page.url().includes('/setup')) {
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
  await expect(page).toHaveURL(/\/w\/[0-9a-f-]+/, { timeout: 30_000 });
  workspaceUrl = new URL(page.url()).pathname.match(/^\/w\/[0-9a-f-]+/)![0];
});
test.afterAll(async () => {
  await page.close();
});

async function newTeamPage(title: string) {
  await page.goto(workspaceUrl);
  // Warten, bis die Seite hydriert ist (Sidebar per Client geladen)
  await page.waitForLoadState('networkidle');
  const before = page.url();
  await page
    .getByTestId('section-TEAM')
    .getByRole('button', { name: 'Seite in Geteilt hinzufügen' })
    .click({ force: true });
  await page.getByTestId('new-page-blank').click();
  await expect(page).not.toHaveURL(before, { timeout: 15_000 });
  await expect(page.getByTestId('page-title')).toHaveValue('');
  await page.getByTestId('page-title').fill(title);
  await page.getByTestId('page-title').blur();
  await expect(page).toHaveTitle(`${title} | Jotion`);
  await page.getByTestId('page-title').press('Enter');
  await expect(editor()).toBeFocused();
}

async function slash(command: string) {
  await page.keyboard.type(`/${command}`);
  await expect(page.getByTestId('slash-menu')).toBeVisible();
  await page.keyboard.press('Enter');
}

/** Neuer leerer Absatz am Dokumentende (auch wenn der letzte Block ein Medienblock ist). */
async function newLineAtEnd() {
  await editor().focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
}

async function saved() {
  await expect(saveState()).toHaveAttribute('data-state', 'saved', { timeout: 15_000 });
}

/** Einfügen wie aus der Zwischenablage (HTML und/oder Text). */
async function paste(data: { html?: string; text?: string }) {
  await page.evaluate(({ html, text }) => {
    const dt = new DataTransfer();
    if (html) dt.setData('text/html', html);
    if (text) dt.setData('text/plain', text);
    const target = document.querySelector('.ProseMirror')!;
    target.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, data);
}

test('Tabelle, Spalten, Inhaltsverzeichnis und Formeln bleiben nach Neuladen erhalten', async () => {
  // Wiederholungen bis die Auswahl stimmt brauchen unter Last länger als 30 s
  test.setTimeout(60_000);
  await newTeamPage('Bausteine');
  const k = page.keyboard;
  await k.type('# Kapitel eins');
  await k.press('Enter');
  await slash('tabelle');
  await expect(editor().locator('table')).toBeVisible();
  await k.type('Name');
  await k.press('Tab');
  await k.type('Wert');
  // Drei Spalten: dritte Kopfzelle überspringen
  await k.press('Tab');
  await k.press('Tab');
  await k.type('Alpha');
  await expect(page.getByTestId('table-menu')).toBeVisible();
  await expect(editor().locator('th').first()).toHaveText('Name');

  // Hinter die Tabelle und weiter
  // Direkt nach dem Tippen kann die Synchronisierung die Auswahl noch in die Zelle zurücksetzen
  // ProseMirror übernimmt die Klick-Auswahl verzögert; ein Update dazwischen schreibt die alte
  // Auswahl zurück. Deshalb erst speichern lassen und prüfen, ob die Auswahl stabil bleibt.
  await saved();
  await expect(async () => {
    await editor().locator('h1').click({ timeout: 2000 });
    await page.waitForTimeout(300);
    const inHeading = await page.evaluate(() => {
      const n = window.getSelection()?.anchorNode;
      const el = n instanceof Element ? n : n?.parentElement;
      return !!el?.closest('h1');
    });
    expect(inHeading).toBe(true);
  }).toPass({ timeout: 10_000 });
  await k.press('End');
  await k.press('Enter');
  await k.type('## Kapitel zwei');
  await expect(editor().locator('table h2')).toHaveCount(0);
  await k.press('Enter');
  await slash('2 spalten');
  const columns = editor().locator('[data-type="column"]');
  await expect(columns).toHaveCount(2);
  await columns.nth(0).locator('p').first().click();
  await k.type('Linke Spalte');
  await columns.nth(1).locator('p').first().click();
  await k.type('Rechte Spalte');

  // Breite ziehen
  const gutter = page.getByTestId('column-gutter').first();
  const box = (await gutter.boundingBox())!;
  const firstBefore = (await columns.nth(0).boundingBox())!.width;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await columns.nth(0).boundingBox())!.width)
    .toBeGreaterThan(firstBefore + 60);

  await editor().locator('h2').click();
  await k.press('Home');
  await k.press('Enter');
  await k.press('ArrowUp');
  await slash('inhaltsverzeichnis');
  await expect(page.getByTestId('toc')).toContainText('Kapitel eins');
  await expect(page.getByTestId('toc')).toContainText('Kapitel zwei');

  // Formel als Block und im Text
  await columns.nth(1).locator('p').first().click();
  await k.press('End');
  await k.press('Enter');
  await slash('formel');
  await page.getByTestId('math-input').fill('E = mc^2');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByTestId('math-block').locator('.katex')).toBeVisible();
  await columns.nth(0).locator('p').first().click();
  await k.press('End');
  await k.type(' mit $$a^2$$');
  await expect(editor().locator('.jt-math-inline .katex')).toBeVisible();
  // Tippen an anderer Stelle darf die Formel nicht ersetzen
  await expect(page.getByTestId('math-block').locator('.katex')).toBeVisible();
  await saved();
  await snap('p3-01-blocks');

  await page.reload();
  await expect(editor().locator('th').first()).toHaveText('Name');
  await expect(editor().locator('td').first()).toHaveText('Alpha');
  await expect(columns).toHaveCount(2);
  await expect(columns.nth(1)).toContainText('Rechte Spalte');
  expect((await columns.nth(0).boundingBox())!.width).toBeGreaterThan(firstBefore + 60);
  await expect(page.getByTestId('toc').locator('a')).toHaveCount(2);
  await expect(page.getByTestId('math-block').locator('.katex')).toBeVisible();
  await expect(editor().locator('.jt-math-inline .katex')).toBeVisible();
});

test('Bild, Datei und PDF hochladen, Beschriftung und Größe', async () => {
  await newTeamPage('Medien');
  await slash('bild');
  await page.getByTestId('media-placeholder').click();
  await page
    .getByTestId('media-file-input')
    .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: PNG });
  const img = page.getByTestId('image-block');
  await expect(img).toHaveAttribute('src', /^\/api\/files\/[0-9a-f-]+$/);
  await page.getByTestId('media-caption').fill('Ein Pixel');
  await page.getByTestId('media-caption').press('Enter');

  await newLineAtEnd();
  await slash('datei');
  await page.getByTestId('media-placeholder').click();
  await page.getByTestId('media-file-input').setInputFiles({
    name: 'notizen.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Hallo Jotion'),
  });
  await expect(page.getByTestId('file-block')).toContainText('notizen.txt');
  // Download-Link liefert die Datei als Anhang
  const href = await page.getByTestId('file-block').getAttribute('href');
  const res = await page.request.get(href!);
  expect(res.headers()['content-disposition']).toMatch(/^attachment/);

  await newLineAtEnd();
  await slash('pdf');
  await page.getByTestId('media-placeholder').click();
  await page.getByTestId('media-file-input').setInputFiles({
    name: 'handbuch.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    ),
  });
  await expect(page.getByTestId('pdf-block')).toHaveAttribute('src', /\?inline=1$/);
  await saved();
  await page.reload();
  await expect(page.getByTestId('image-block')).toBeVisible();
  await expect(page.getByTestId('media-caption').first()).toHaveValue('Ein Pixel');
  await expect(page.getByTestId('file-block')).toContainText('notizen.txt');
  await snap('p3-02-media');
});

test('Einfügen aus Google Docs und Markdown, eingefügte Bilder werden hochgeladen', async () => {
  await newTeamPage('Eingefügt');
  await paste({
    html: `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-weight:400">Aus Docs</span></h2><p dir="ltr"><span style="font-weight:700">fetter</span><span style="font-weight:400"> Text</span></p><ul><li><p><span>Punkt</span></p></li></ul><p><span><img src="data:image/png;base64,${PNG.toString('base64')}" width="10" height="10"></span></p></b>`,
    text: 'Aus Docs',
  });
  await expect(editor().locator('h2')).toHaveText('Aus Docs');
  await expect(editor().locator('strong')).toHaveText('fetter');
  await expect(editor().locator('ul li')).toHaveText('Punkt');
  await expect(page.getByTestId('image-block')).toHaveAttribute('src', /^\/api\/files\//, {
    timeout: 15_000,
  });

  await page.keyboard.press('Control+End');
  await paste({ text: '## Markdown\n\n- [x] erledigt\n- [ ] offen\n\n**fett** und `code`' });
  await expect(editor().locator('h2', { hasText: 'Markdown' })).toBeVisible();
  await expect(editor().locator('ul[data-type="taskList"] li')).toHaveCount(2);
  await expect(editor().locator('code', { hasText: 'code' })).toBeVisible();
  // Das zuvor eingefügte Bild darf durch das zweite Einfügen nicht ersetzt werden
  await expect(page.getByTestId('image-block')).toHaveCount(1);
  await saved();
  // Kein data:-Bild im gespeicherten Dokument
  await page.reload();
  await expect(page.getByTestId('image-block')).toHaveAttribute('src', /^\/api\/files\//);
});

test('Erwähnungen von Person, Seite und Datum', async () => {
  await newTeamPage('Erwähnungen');
  await page.keyboard.type('Hallo @Ale');
  await expect(page.getByTestId('mention-menu')).toContainText('Alex Beispiel');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mention').first()).toHaveText('@Alex Beispiel');
  await page.keyboard.type('siehe @Medien');
  await expect(page.getByTestId('mention-menu')).toContainText('Medien');
  await page.keyboard.press('Enter');
  await expect(editor().locator('a[data-testid="mention"]')).toContainText('Medien');
  await page.keyboard.type('am @heute');
  await expect(page.getByTestId('mention-menu')).toContainText('Heute');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mention')).toHaveCount(3);
  await saved();
  await page.reload();
  await expect(page.getByTestId('mention')).toHaveCount(3);
  await editor().locator('a[data-testid="mention"]').click();
  await expect(page).toHaveTitle('Medien | Jotion');
});

test('Erwähnung legt eine neue Unterseite an', async () => {
  await newTeamPage('Mit Unterseite');
  await page.keyboard.type('Plan: @Reiseplanung');
  const menu = page.getByTestId('mention-menu');
  await expect(menu).toContainText('Neue Seite');
  await menu.getByRole('option', { name: /Neue Unterseite „Reiseplanung“/ }).click();
  const mention = editor().locator('a[data-testid="mention"]', { hasText: 'Reiseplanung' });
  await expect(mention).toBeVisible();
  await saved();
  await mention.click();
  await expect(page).toHaveTitle('Reiseplanung | Jotion');
});

test('Rückverweise: Erwähnung erscheint auf der Zielseite', async () => {
  await newTeamPage('Rückziel');
  await saved();
  await newTeamPage('Verweisquelle');
  await page.keyboard.type('Siehe @Rückziel');
  await expect(page.getByTestId('mention-menu')).toContainText('Rückziel');
  await page.keyboard.press('Enter');
  await saved();
  await editor().locator('a[data-testid="mention"]', { hasText: 'Rückziel' }).click();
  await expect(page).toHaveTitle('Rückziel | Jotion');
  const toggle = page.getByTestId('backlinks-toggle');
  await expect(toggle).toHaveText('1 Rückverweis');
  await toggle.click();
  await expect(page.getByTestId('backlink')).toContainText('Verweisquelle');
  // Im Seitenmenü ausblendbar
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByRole('menuitem', { name: 'Rückverweise anzeigen' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('backlinks')).toHaveCount(0);
});

test('Seitenleiste: Abschnitt sortieren, kürzen und „Mehr“ öffnen', async () => {
  await page.goto(workspaceUrl);
  await page.waitForLoadState('networkidle');
  const team = page.getByTestId('section-TEAM');
  const top = team.locator('[role="tree"] > [role="treeitem"]');
  await team.hover();
  await page.getByTestId('section-menu-TEAM').click();
  await page.getByTestId('section-sort').click();
  await page.getByTestId('section-sort-alpha').click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  const titles = await top.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  const sorted = [...titles].sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }));
  expect(titles).toEqual(sorted);
  // Nur 5 anzeigen: der Rest steckt unter „Mehr“
  await team.hover();
  await page.getByTestId('section-menu-TEAM').click();
  await page.getByTestId('section-limit').click();
  await page.getByTestId('section-limit-5').click();
  await expect(top).toHaveCount(5);
  await page.getByTestId('section-more-TEAM').click();
  const panel = page.getByTestId('section-panel');
  await expect(panel).toBeVisible();
  expect(await panel.getByTestId('section-panel-item').count()).toBeGreaterThan(5);
  await panel.getByTestId('section-panel-search').fill('Rückziel');
  // Nur Treffer mit dem Suchbegriff (bei wiederholten Läufen kann es mehrere geben)
  await expect(panel.getByTestId('section-panel-item').first()).toHaveText('Rückziel');
  expect(
    await panel
      .getByTestId('section-panel-item')
      .evaluateAll((els) => els.every((e) => e.textContent === 'Rückziel')),
  ).toBe(true);
  await panel.getByTestId('section-panel-item').first().click();
  await expect(page).toHaveTitle('Rückziel | Jotion');
  await expect(panel).toHaveCount(0);
  // Bleibt nach dem Neuladen erhalten (im Browser gespeichert); danach zurücksetzen
  await page.reload();
  await expect(top).toHaveCount(5);
  await page.evaluate(() => localStorage.removeItem('jotion:sidebar-sections'));
});

test('Seitenmenü: Verschieben nach … und Rückgängig', async () => {
  await newTeamPage('Umzugsziel');
  await saved();
  await newTeamPage('Umzugsgut');
  await page.keyboard.type('Wird gleich zurückgenommen');
  await saved();
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  // Wiederherstellen ist ausgegraut, solange nichts zurückgenommen wurde
  await expect(page.getByTestId('page-redo')).toBeDisabled();
  await page.getByTestId('page-undo').click();
  await expect(editor()).not.toContainText('zurückgenommen');
  // Das Menü bleibt offen, Wiederherstellen holt den Text zurück
  await page.getByTestId('page-redo').click();
  await expect(editor()).toContainText('Wird gleich zurückgenommen');
  await page.getByTestId('page-undo').click();
  await expect(editor()).not.toContainText('zurückgenommen');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByTestId('page-move-to').click();
  await page.getByTestId('quick-search-input').fill('Umzugsziel');
  await page.getByTestId('quick-search-result').filter({ hasText: 'Umzugsziel' }).first().click();
  await expect(page.getByRole('navigation', { name: 'Pfad' })).toContainText('Umzugsziel');
});

const treeRow = (title: string) => page.locator(`[data-testid="tree-item"][data-title="${title}"]`);
const treeLink = (title: string) => treeRow(title).locator('[data-tree-link]');

test('Seitenleiste per Tastatur: Pfeile, F2, Strg+D, Verschieben, Strg+Entf mit Rückgängig', async () => {
  const id = Date.now().toString(36).slice(-5);
  const a = `Taste A ${id}`;
  const b = `Taste B ${id}`;
  await newTeamPage(a);
  await saved();
  // Klick auf den Eintrag setzt den Fokus, die Pfeile wandern durch den Baum
  await treeLink(a).click();
  await expect(treeLink(a)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(treeLink(a)).not.toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(treeLink(a)).toBeFocused();

  // F2: direkt in der Seitenleiste umbenennen
  await page.keyboard.press('F2');
  await page.getByTestId('tree-rename').fill(b);
  await page.keyboard.press('Enter');
  await expect(treeRow(b)).toBeVisible();
  await expect(page).toHaveTitle(`${b} | Jotion`);
  await expect(treeLink(b)).toBeFocused();

  // Strg+Shift+↑ verschiebt die Seite vor ihr Geschwister
  const titles = () =>
    page
      .getByTestId('section-TEAM')
      .locator(':scope [role="tree"] > [role="treeitem"] > [data-testid="tree-item"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-title')));
  const before = (await titles()).indexOf(b);
  expect(before).toBeGreaterThan(0);
  await page.keyboard.press('Control+Shift+ArrowUp');
  await expect.poll(async () => (await titles()).indexOf(b)).toBe(before - 1);

  // Strg+D dupliziert, ohne die Seite zu wechseln
  const url = page.url();
  await treeLink(b).focus();
  await page.keyboard.press('Control+d');
  await expect(treeRow(`${b} (Kopie)`)).toBeVisible();
  expect(page.url()).toBe(url);

  // Strg+Entf legt sie in den Papierkorb, „Rückgängig“ im Hinweis holt sie zurück
  await treeLink(b).focus();
  await page.keyboard.press('Control+Delete');
  await expect(treeRow(b)).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(treeRow(b)).toBeVisible();
});

test('Seitenleiste: Doppelklick benennt um, Menü mit Umbenennen, Duplizieren, Verschieben', async () => {
  const id = Date.now().toString(36).slice(-5);
  const a = `Doppel ${id}`;
  await newTeamPage(a);
  await saved();
  // Escape bricht das Umbenennen ab
  await treeLink(a).dblclick();
  await page.getByTestId('tree-rename').fill('Wird verworfen');
  await page.keyboard.press('Escape');
  await expect(treeRow(a)).toBeVisible();
  // Über das Menü „⋯“
  await treeRow(a).hover();
  await treeRow(a).getByRole('button', { name: 'Weitere Aktionen' }).click();
  await expect(page.getByTestId('page-item-duplicate')).toContainText('Strg+D');
  await expect(page.getByTestId('page-item-move')).toBeVisible();
  await expect(page.getByTestId('page-item-new-tab')).toBeVisible();
  await page.getByTestId('page-item-rename').click();
  await page.getByTestId('tree-rename').fill(`${a} neu`);
  await page.keyboard.press('Enter');
  await expect(treeRow(`${a} neu`)).toBeVisible();
});

test('Editor: Strg+D dupliziert den Block', async () => {
  await newTeamPage('Block doppelt');
  await page.keyboard.type('Zeile eins');
  await page.keyboard.press('Control+d');
  await expect(editor().locator('p', { hasText: 'Zeile eins' })).toHaveCount(2);
  // Der Cursor steht in der Kopie: Tippen landet in der zweiten Zeile
  await page.keyboard.type(' kopiert');
  await expect(editor().locator('p').nth(1)).toHaveText('Zeile eins kopiert');
});

test('Globale Kürzel: Übersicht, Theme, übergeordnete Seite, neue Seite', async () => {
  const ws = workspaceUrl.split('/')[2]!;
  const parent = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: 'Kürzel Eltern', scope: 'TEAM' },
  });
  const { id: parentId } = (await parent.json()) as { id: string };
  const child = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: 'Kürzel Kind', parentId },
  });
  const { id: childId } = (await child.json()) as { id: string };
  await page.goto(`${workspaceUrl}/p/${childId}`);
  await expect(page).toHaveTitle('Kürzel Kind | Jotion');

  // Strg+/ zeigt die Übersicht mit Abschnitten
  await page.keyboard.press('Control+/');
  const list = page.getByTestId('shortcuts-list');
  await expect(list).toContainText('Seitenleiste');
  await expect(list).toContainText('Block duplizieren');
  await page.keyboard.press('Escape');

  // Strg+Shift+L wechselt hell und dunkel
  const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
  const wasDark = await dark();
  await page.keyboard.press('Control+Shift+L');
  await expect.poll(dark).toBe(!wasDark);
  await page.keyboard.press('Control+Shift+L');
  await expect.poll(dark).toBe(wasDark);

  // Strg+Shift+U springt zur übergeordneten Seite
  await page.keyboard.press('Control+Shift+U');
  await expect(page).toHaveTitle('Kürzel Eltern | Jotion');
  expect(page.url()).toContain(parentId);

  // Strg+Alt+N legt eine neue private Seite an
  const before = page.url();
  await page.keyboard.press('Control+Alt+N');
  await expect(page).not.toHaveURL(before);
  await expect(page.getByTestId('page-title')).toHaveValue('');
});

test('Knöpfe zeigen beim Drücken einen dunkleren Hintergrund', async () => {
  await newTeamPage('Gedrückt');
  const btn = page.getByTestId('nav-search');
  const box = (await btn.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const hover = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.mouse.down();
  const pressed = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
  // Wegziehen vor dem Loslassen: kein Klick auslösen
  await page.mouse.move(box.x + box.width / 2, box.y + 400);
  await page.mouse.up();
  expect(pressed).not.toBe(hover);
});

test('Einbettung nur von erlaubten Anbietern, Lesezeichen', async () => {
  await newTeamPage('Einbettungen');
  await slash('einbetten');
  await page.getByTestId('embed-placeholder').click();
  await page.getByTestId('embed-url-input').fill('https://evil.example/video');
  await page.getByTestId('embed-url-input').press('Enter');
  await expect(page.getByText('Dieser Anbieter kann nicht eingebettet werden')).toBeVisible();
  await page.getByTestId('embed-url-input').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByTestId('embed-url-input').press('Enter');
  const frame = page.getByTestId('embed').locator('iframe');
  await expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  // Vergrößern öffnet die Einbettung groß in einem Fenster, mit Anbietername
  await page.getByTestId('embed').hover();
  await expect(page.getByTestId('embed')).toContainText('YouTube');
  await page.getByTestId('embed-expand').click();
  await expect(page.getByTestId('embed-dialog').locator('iframe')).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  );
  await page.getByTestId('embed-dialog-close').click();
  await expect(page.getByTestId('embed-dialog')).toHaveCount(0);
  await expect(frame).toHaveAttribute('sandbox', /allow-scripts/);

  await newLineAtEnd();
  await slash('lesezeichen');
  await page.getByTestId('bookmark-placeholder').click();
  await page.getByTestId('bookmark-url-input').fill('https://example.com/');
  await page.getByTestId('bookmark-url-input').press('Enter');
  // Ohne Internetzugang im Testlauf: Karte mit Adresse (Fallback)
  await expect(page.getByTestId('bookmark')).toContainText('example.com', { timeout: 15_000 });
  // Private Ziele lehnt der Server ab
  await newLineAtEnd();
  await slash('lesezeichen');
  await page.getByTestId('bookmark-placeholder').click();
  await page.getByTestId('bookmark-url-input').fill('http://169.254.169.254/latest/meta-data/');
  await page.getByTestId('bookmark-url-input').press('Enter');
  await expect(page.getByText('Adresse nicht erlaubt')).toBeVisible();
  await snap('p3-03-embeds');
});

test('Rechteckauswahl markiert mehrere Blöcke, Entf löscht sie', async () => {
  await newTeamPage('Auswahl');
  for (const t of ['Eins', 'Zwei', 'Drei', 'Vier']) {
    await page.keyboard.type(t);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.type('Fünf');
  await saved();
  const paras = editor().locator('p');
  const first = (await paras.nth(0).boundingBox())!;
  const third = (await paras.nth(2).boundingBox())!;
  // Start im linken Seitenrand, neben den Blöcken
  await page.mouse.move(first.x - 60, first.y - 4);
  await page.mouse.down();
  await page.mouse.move(first.x + 40, third.y + third.height / 2, { steps: 8 });
  await expect(page.getByTestId('select-rect')).toBeVisible();
  await page.mouse.up();
  await expect(editor().locator('.jt-block-selected')).toHaveCount(3);
  await page.keyboard.press('Backspace');
  await expect(editor()).not.toContainText('Zwei');
  await expect(editor()).toContainText('Vier');
  await expect(editor()).toContainText('Fünf');
});

test('Volltextsuche findet Inhalte mit Ausschnitt und springt zum Block', async () => {
  await page.goto(workspaceUrl);
  await page.keyboard.press('Control+k');
  await page.getByTestId('quick-search-input').fill('Rechte Spalte');
  const result = page.getByTestId('quick-search-result').first();
  await expect(result).toContainText('Bausteine');
  await expect(result.getByTestId('search-snippet')).toContainText('Rechte Spalte');
  await expect(page.getByTestId('search-filters')).toBeVisible();
  await page.getByRole('button', { name: 'Nur Titel' }).click();
  await expect(page.getByText('Keine passenden Seiten')).toBeVisible();
  await page.getByRole('button', { name: 'Nur Titel' }).click();
  await expect(result).toContainText('Bausteine');
  await snap('p3-04-search');
  await page.getByTestId('quick-search-input').press('Enter');
  await expect(page).toHaveTitle('Bausteine | Jotion');
  await expect(page).toHaveURL(/#.+/);
});

test('Seite duplizieren mit Inhalt', async () => {
  await page.goto(workspaceUrl);
  await page.keyboard.press('Control+k');
  await page.getByTestId('quick-search-input').fill('Bausteine');
  // Treffer per Titel wählen (Liste zeigt bis zur Antwort noch die vorigen Ergebnisse)
  await page.getByTestId('quick-search-result').filter({ hasText: 'Bausteine' }).first().click();
  await expect(page).toHaveTitle('Bausteine | Jotion');
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByRole('menuitem', { name: 'Duplizieren' }).click();
  await expect(page).toHaveTitle('Bausteine (Kopie) | Jotion');
  await expect(editor().locator('td').first()).toHaveText('Alpha');
  await expect(page.getByTestId('toc')).toContainText('Kapitel zwei');
});

test('Drucken: Druckansicht und PDF', async () => {
  await page.keyboard.press('Control+p');
  await expect(page).toHaveURL(/\/print\/[0-9a-f-]+$/);
  await expect(page.getByTestId('print-title')).toHaveText('Bausteine (Kopie)');
  await expect(page.getByTestId('print-content').locator('td').first()).toHaveText('Alpha');
  await expect(page.getByTestId('print-content').locator('.katex').first()).toBeVisible();
  await expect(page.getByTestId('print-content')).toHaveAttribute('contenteditable', 'false');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('print-options')).toBeHidden();
  await snap('p3-05-print');
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(5000);
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveTitle('Bausteine (Kopie) | Jotion');
});

test('Performance: Seite mit 5.000 Blöcken öffnen', async () => {
  test.setTimeout(180_000);
  await newTeamPage('Groß');
  // In Portionen einfügen (wie mehrfaches Einfügen größerer Texte)
  for (let chunk = 0; chunk < 10; chunk++) {
    const html = Array.from(
      { length: 500 },
      (_, i) => `<p>Absatz Nummer ${chunk * 500 + i + 1}</p>`,
    ).join('');
    await paste({ html });
    await expect
      .poll(() => editor().locator('> p').count(), { timeout: 30_000 })
      .toBeGreaterThanOrEqual((chunk + 1) * 499);
  }

  await saved();
  const url = page.url();
  // Messung: Navigation bis alle Blöcke im Editor sind
  await page.goto(`${workspaceUrl}`);
  const start = Date.now();
  await page.goto(url);
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="editor"]')?.childElementCount ?? 0) >= 4990,
    undefined,
    { timeout: 30_000, polling: 50 },
  );
  const openMs = Date.now() - start;
  // Tipp-Latenz im Browser gemessen (ohne Playwright-Overhead): Einfügen eines Zeichens bis
  // zur Verarbeitung durch den Editor und erzwungenem Layout
  await editor().locator('> p').last().click();
  await page.keyboard.press('End');
  const latency = await page.evaluate(async () => {
    const times: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t = performance.now();
      document.execCommand('insertText', false, 'z');
      await new Promise((r) => setTimeout(r, 0));
      void document.body.offsetHeight;
      times.push(performance.now() - t);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    times.sort((a, b) => a - b);
    return { p50: times[20]!, p95: times[37]! };
  });
  await expect(editor().locator('> p').last()).toContainText('zzzzzzzzzz');
  console.log(
    `[perf] 5000 Blöcke öffnen: ${openMs} ms, Tippen p50 ${latency.p50.toFixed(1)} ms, p95 ${latency.p95.toFixed(1)} ms`,
  );
  test.info().annotations.push({
    type: 'perf',
    description: `open=${openMs}ms p95=${latency.p95.toFixed(1)}ms`,
  });
  // Ziel 1,5 s auf einem Mittelklasse-Laptop; im Container-Testlauf mit Puffer
  expect(openMs).toBeLessThan(4000);
  // Regressionsschutz: Ziel p95 < 16 ms wird auf der Test-VM nicht erreicht (siehe Roadmap)
  expect(latency.p95).toBeLessThan(100);
});

test('Toggle-Überschriften: per Slash und "> " in einer Überschrift, Backspace macht sie zurück', async () => {
  await newTeamPage('Toggle-Überschriften');
  const k = page.keyboard;
  // "### " und dann "> " ergibt eine Toggle-Überschrift 3
  await k.type('### ');
  await k.type('> ');
  await k.type('Drei');
  await expect(editor().locator('summary[data-level="3"]')).toHaveText('Drei');
  // Backspace am Anfang macht wieder eine normale Überschrift daraus
  // Im Tempo eines Menschen: ProseMirror übernimmt die Auswahl aus dem DOM verzögert
  for (let i = 0; i < 4; i++) {
    await k.press('ArrowLeft');
    await page.waitForTimeout(150);
  }
  await k.press('Backspace');
  await expect(editor().locator('h3')).toHaveText('Drei');
  await expect(editor().locator('summary[data-level="3"]')).toHaveCount(0);

  // Per Slash: Toggle-Überschrift 2 mit Inhalt
  await k.press('End');
  await page.waitForTimeout(150);
  await k.press('Enter');
  await slash('toggle überschrift 2');
  await expect(editor().locator('summary[data-level="2"]')).toBeVisible();
  await k.type('Kapitel');
  await k.press('Enter');
  await k.type('Innen');
  await expect(editor().getByText('Innen')).toBeVisible();
  // Zuklappen versteckt den Inhalt
  await editor().locator('.jt-toggle > button').first().click();
  await expect(editor().getByText('Innen')).toBeHidden();

  await saved();
  await page.reload();
  await expect(editor().locator('summary[data-level="2"]')).toHaveText('Kapitel');
  await expect(editor().getByText('Innen')).toBeHidden();
  await expect(editor().locator('h3')).toHaveText('Drei');
});

test('Blocktyp-Kürzel wie in Notion: Strg+Alt+4 bis 8', async () => {
  await newTeamPage('Kürzel');
  const k = page.keyboard;
  await k.type('Aufgabe');
  await k.press('Control+Alt+4');
  await expect(editor().locator('ul[data-type="taskList"]')).toContainText('Aufgabe');
  await k.press('Control+Alt+4');
  await k.press('Control+Alt+5');
  await expect(editor().locator('ul:not([data-type]) li')).toHaveText('Aufgabe');
  await k.press('Control+Alt+6');
  await expect(editor().locator('ol li')).toHaveText('Aufgabe');
  await k.press('Control+Alt+6');
  await k.press('Control+Alt+8');
  await expect(editor().locator('pre')).toHaveText('Aufgabe');
  await k.press('Control+Alt+8');
  await k.press('Control+Alt+7');
  await expect(editor().locator('.jt-toggle')).toContainText('Aufgabe');
});

test('Block verschieben mit Strg+Shift+Pfeil wie in Notion', async () => {
  await newTeamPage('Verschieben');
  const k = page.keyboard;
  await k.type('Eins');
  await k.press('Enter');
  await k.type('Zwei');
  await k.press('Enter');
  await k.type('Drei');
  const paras = editor().locator('> p');
  await expect(paras).toHaveText(['Eins', 'Zwei', 'Drei']);
  await k.press('Control+Shift+ArrowUp');
  await expect(paras).toHaveText(['Eins', 'Drei', 'Zwei']);
  await k.press('Control+Shift+ArrowUp');
  await expect(paras).toHaveText(['Drei', 'Eins', 'Zwei']);
  // Am Anfang passiert nichts, Tippen landet weiter im verschobenen Block
  await k.press('Control+Shift+ArrowUp');
  await k.type('!');
  await expect(paras).toHaveText(['Drei!', 'Eins', 'Zwei']);
  await k.press('Control+Shift+ArrowDown');
  await expect(paras).toHaveText(['Eins', 'Drei!', 'Zwei']);
});

test('Farben im Slash-Menü: "/rot" und "/blau hintergrund" färben den Block', async () => {
  await newTeamPage('Farben');
  const k = page.keyboard;
  await k.type('Warnung ');
  await slash('rot');
  await expect(editor().locator('p[data-block-color="red"]')).toHaveText('Warnung');
  await k.press('Enter');
  await k.type('Hinweis ');
  await k.type('/blau hintergrund');
  await expect(page.getByTestId('slash-menu').getByRole('option')).toHaveCount(1);
  await k.press('Enter');
  await expect(editor().locator('p[data-block-color="blue_background"]')).toHaveText('Hinweis');
  await saved();
});

test('"[[" wie in Notion: Seite suchen und verlinken', async () => {
  await newTeamPage('Klammern');
  await page.keyboard.type('Mehr dazu[[Medi');
  const menu = page.getByTestId('mention-menu');
  await expect(menu).toContainText('Medien');
  // Nur Seiten, keine Personen oder Datumsangaben
  await expect(menu).not.toContainText('Heute');
  await page.keyboard.press('Enter');
  await expect(editor().locator('a[data-testid="mention"]')).toContainText('Medien');
  await expect(editor()).not.toContainText('[[');
  await expect(editor()).toContainText('Mehr dazu');
});

test('Strg+Enter hakt To-dos ab und klappt Toggles auf und zu', async () => {
  await newTeamPage('Strg Enter');
  const k = page.keyboard;
  await k.type('[] Einkaufen');
  const item = editor().locator('ul[data-type="taskList"] > li');
  await expect(item).toHaveAttribute('data-checked', 'false');
  await k.press('Control+Enter');
  await expect(item).toHaveAttribute('data-checked', 'true');
  await k.press('Control+Enter');
  await expect(item).toHaveAttribute('data-checked', 'false');

  await k.press('Enter');
  await k.press('Enter');
  await k.type('> Mehr');
  // Tiptap klappt neue Toggles per setTimeout auf: erst danach weitertippen
  await expect(editor().locator('.jt-toggle.is-open')).toHaveCount(1);
  await k.press('Enter');
  await k.type('Inhalt');
  await expect(editor().getByText('Inhalt')).toBeVisible();
  await k.press('Control+Enter');
  await expect(editor().getByText('Inhalt')).toBeHidden();
});

test('Codeblock wie in Notion: Sprache wählen, kopieren, Mermaid-Diagramm', async () => {
  await newTeamPage(`Code ${Date.now()}`);
  const k = page.keyboard;
  await k.type('```mermaid ');
  await k.type('graph TD');
  await k.press('Enter');
  await k.type('A-->B');
  const block = editor().locator('[data-type="codeBlock"]');
  await block.hover();
  await expect(block.getByTestId('code-language')).toHaveText('Mermaid');
  await expect(block.getByTestId('mermaid-preview').locator('svg')).toBeVisible({
    timeout: 15_000,
  });
  // Sprache über die Suche wechseln: Vorschau verschwindet, Hervorhebung bleibt
  await block.getByTestId('code-language').click();
  await page.getByTestId('code-language-search').fill('pyth');
  await page.keyboard.press('Enter');
  await block.hover();
  await expect(block.getByTestId('code-language')).toHaveText('Python');
  await expect(block.getByTestId('mermaid-preview')).toHaveCount(0);
  await expect(block.locator('code')).toHaveClass(/language-python/);
  // Kopieren legt den Code in die Zwischenablage
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await block.getByTestId('code-copy').click();
  await expect(block.getByTestId('code-copy')).toHaveText('Kopiert');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('graph TD\nA-->B');
  await saved();
  await page.reload();
  await expect(editor().locator('[data-type="codeBlock"] code')).toHaveClass(/language-python/);
});

test('Tab im Codeblock rückt ein, Shift+Tab rückt aus', async () => {
  await newTeamPage(`Tab ${Date.now()}`);
  const k = page.keyboard;
  await k.type('```js ');
  await k.type('if (x) {');
  await k.press('Enter');
  await k.press('Tab');
  await k.type('y();');
  const code = editor().locator('[data-type="codeBlock"] code');
  await expect(code).toHaveText('if (x) {\n  y();');
  await expect(editor()).toBeFocused();
  await k.press('Shift+Tab');
  await expect(code).toHaveText('if (x) {\ny();');
});

test('Seitenmenü zeigt die Wortzahl wie Notion', async () => {
  await newTeamPage(`Wörter ${Date.now()}`);
  await page.keyboard.type('Eins zwei drei');
  await page.keyboard.press('Enter');
  await page.keyboard.type('vier – fünf');
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await expect(page.getByTestId('word-count')).toHaveText('5 Wörter');
  await page.keyboard.press('Escape');
});

test('Strg+K mit markiertem Text verlinkt ihn wie in Notion', async () => {
  await newTeamPage(`Link ${Date.now()}`);
  await page.keyboard.type('Zur Doku');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('ControlOrMeta+k');
  // Nicht die Schnellsuche, sondern das Link-Feld
  await expect(page.getByTestId('quick-search-input')).toHaveCount(0);
  await page.getByTestId('link-input').fill('example.com/doku');
  await page.getByTestId('link-input').press('Enter');
  await expect(editor().locator('a[href="https://example.com/doku"]')).toHaveText('Zur Doku');
  // Ohne Auswahl bleibt Strg+K die Suche
  await editor().press('End');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('quick-search-input')).toBeVisible();
  await page.keyboard.press('Escape');
});
