import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * App "Dateien": Dateien von Seiten und private Ablage, Hochladen per Knopf und Ziehen, Betrachter,
 * Auswahl mit ZIP und Löschen, dazu die Bedienung am Handy. Läuft allein und nach den anderen.
 */

const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36).slice(-4);
const ctxOptions = {
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
  viewport: { width: 1400, height: 900 },
};

test.describe.configure({ mode: 'serial' });

let page: Page;
let ws = '';
let pageId = '';
const ALBUM = `Album ${RUN}`;
const BEACH = `strand-${RUN}.png`;
const FOREST = `wald-${RUN}.png`;
const NOTE = `notiz-${RUN}.txt`;

async function login(p: Page) {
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

/** Bild mit Farbverlauf im Browser malen */
async function picture(p: Page, from: string, to: string): Promise<Buffer> {
  const data = await p.evaluate(
    ([a, b]) => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 600;
      const g = c.getContext('2d')!;
      const fill = g.createLinearGradient(0, 0, 900, 600);
      fill.addColorStop(0, a!);
      fill.addColorStop(1, b!);
      g.fillStyle = fill;
      g.fillRect(0, 0, 900, 600);
      return c.toDataURL('image/png').split(',')[1]!;
    },
    [from, to],
  );
  return Buffer.from(data, 'base64');
}

const item = (p: Page, name: string) => p.locator(`[data-testid="file-item"][data-name="${name}"]`);
const openApp = async (p: Page) => {
  await p.goto(`/w/${ws}/tools/files`);
  await expect(p.getByTestId('tool-files')).toBeVisible();
};

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  page = await browser.newPage(ctxOptions);
  await login(page);
  ws = page.url().split('/w/')[1]!;
  pageId = await page.evaluate(
    async ({ ws, title }) => {
      const res = await fetch(`/api/workspaces/${ws}/pages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title, scope: 'TEAM' }),
      });
      return (await res.json()).id;
    },
    { ws, title: ALBUM },
  );
});
test.afterAll(() => page?.close());

test('Hochladen per Knopf und durch Hineinziehen landet in der Ablage', async () => {
  await openApp(page);
  await page
    .getByTestId('files-upload-input')
    .first()
    .setInputFiles([
      { name: BEACH, mimeType: 'image/png', buffer: await picture(page, '#ffd27a', '#2b8fc4') },
      { name: FOREST, mimeType: 'image/png', buffer: await picture(page, '#a7d99b', '#1f5a41') },
    ]);
  await expect(item(page, BEACH)).toBeVisible();
  await expect(item(page, FOREST)).toBeVisible();

  const transfer = await page.evaluateHandle((name) => {
    const d = new DataTransfer();
    d.items.add(new File(['Merkzettel'], name, { type: 'text/plain' }));
    return d;
  }, NOTE);
  const target = page.getByTestId('files-drop');
  await target.dispatchEvent('dragenter', { dataTransfer: transfer });
  await expect(page.getByTestId('files-drop-overlay')).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByTestId('files-drop-overlay')).toBeHidden();
  await expect(item(page, NOTE)).toBeVisible();
  await expect(page.getByTestId('files-storage')).toContainText('Dokumente');
});

test('Umbenennen, Ordner, Suche und Filter', async () => {
  await page.getByTestId('files-where-shelf').click();
  await page.getByTestId('files-new-folder').click();
  await page.getByTestId('files-name').fill(`Schule ${RUN}`);
  await page.getByTestId('files-name-save').click();
  const folder = page.locator(`[data-testid="files-folder"][data-name="Schule ${RUN}"]`);
  await expect(folder).toBeVisible();

  await item(page, NOTE).getByTestId('file-menu').click();
  await page.getByRole('menuitem', { name: 'In Ordner legen' }).click();
  await page.getByRole('menuitem', { name: `Schule ${RUN}` }).click();
  await expect(folder).toContainText('1');
  await folder.click();
  await expect(item(page, NOTE)).toBeVisible();
  await expect(item(page, BEACH)).toBeHidden();

  await item(page, NOTE).getByTestId('file-menu').click();
  await page.getByTestId('file-rename').click();
  await page.getByTestId('files-name').fill(`plan-${RUN}.txt`);
  await page.getByTestId('files-name-save').click();
  await expect(item(page, `plan-${RUN}.txt`)).toBeVisible();

  // Ordner löschen behält die Datei
  await page.getByTestId('files-folder-menu').click();
  await page.getByTestId('files-folder-delete').click();
  await page.getByTestId('files-confirm').click();
  await expect(folder).toBeHidden();
  await page.getByTestId('files-where-all').click();
  await expect(item(page, `plan-${RUN}.txt`)).toBeVisible();

  await page.getByTestId('files-search').fill(`WALD-${RUN}`);
  await expect(item(page, BEACH)).toBeHidden();
  await expect(item(page, FOREST)).toBeVisible();
  await page.getByTestId('files-search').fill(RUN);
  await expect(item(page, BEACH)).toBeVisible();
  await page.getByTestId('files-kind-document').click();
  await expect(item(page, BEACH)).toBeHidden();
  await expect(item(page, `plan-${RUN}.txt`)).toBeVisible();
  await page.getByTestId('files-kind-document').click();
});

test('Betrachter blättert mit Pfeiltasten und lädt herunter', async () => {
  // Neueste zuerst: Notiz, Wald, Strand
  await item(page, FOREST).getByTestId('file-open').click();
  const viewer = page.getByTestId('file-viewer');
  await expect(viewer).toHaveAttribute('data-name', FOREST);
  await expect(page.getByTestId('file-viewer-image')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toHaveAttribute('data-name', BEACH);
  await page.getByTestId('file-viewer-previous').click();
  await expect(viewer).toHaveAttribute('data-name', FOREST);
  await page.keyboard.press('ArrowLeft');
  await expect(viewer).toHaveAttribute('data-name', `plan-${RUN}.txt`);
  const download = page.waitForEvent('download');
  await page.getByTestId('file-viewer-download').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`plan-${RUN}.txt`);
  expect(await readFile(await file.path(), 'utf8')).toBe('Merkzettel');
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
});

test('In eine Seite einfügen und von dort zurückfinden', async () => {
  await item(page, BEACH).getByTestId('file-menu').click();
  await page.getByTestId('file-insert').click();
  await page.keyboard.type(ALBUM);
  await page.getByRole('dialog').getByText(ALBUM).first().click();
  await expect(page.getByText('In die Seite eingefügt')).toBeVisible();
  await expect(item(page, BEACH)).toContainText(ALBUM);
  await page.getByTestId('files-where-pages').click();
  await expect(item(page, FOREST)).toBeHidden();

  await page.getByTestId('files-view-list').click();
  await expect(page.getByTestId('files-list')).toBeVisible();
  await item(page, BEACH).getByTestId('file-open').click();
  await page.getByTestId('file-viewer-page').click();
  await page.waitForURL(new RegExp(pageId));
  await expect(page.locator('.ProseMirror img')).toBeVisible();
});

test('Fotos nach Monaten, ZIP und Löschen', async () => {
  await openApp(page);
  await page.getByTestId('files-view-photos').click();
  const month = new Date().toLocaleDateString('de-DE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });
  await expect(page.getByTestId('files-month').first()).toContainText(month);
  await expect(item(page, `plan-${RUN}.txt`)).toBeHidden();
  await page.getByTestId('files-view-grid').click();

  for (const name of [BEACH, FOREST]) {
    await item(page, name).hover();
    await item(page, name).getByTestId('file-check').click();
  }
  await expect(page.getByTestId('files-selection')).toContainText('2 ausgewählt');
  const download = page.waitForEvent('download');
  await page.getByTestId('files-zip').click();
  const zip = await readFile(await (await download).path());
  expect(zip.subarray(0, 2).toString()).toBe('PK');
  expect(zip.includes(BEACH) && zip.includes(FOREST)).toBe(true);

  await page.getByTestId('files-remove-selected').click();
  await page.getByTestId('files-confirm').click();
  await expect(item(page, FOREST)).toBeHidden();
  await expect(page.getByTestId('files-selection')).toBeHidden();
  // Liegt noch auf der Seite und bleibt deshalb erhalten
  await expect(item(page, BEACH)).toContainText(ALBUM);
});

test('Handy: Kamera, Wischen im Betrachter und langes Drücken zum Auswählen', async ({
  browser,
}) => {
  const phone = await browser.newContext({
    ...ctxOptions,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    storageState: await page.context().storageState(),
  });
  const p = await phone.newPage();
  await openApp(p);
  await expect(p.getByTestId('files-camera')).toBeVisible();
  await expect(p.getByTestId('files-camera-input')).toHaveAttribute('capture', 'environment');
  const photo = `foto-${RUN}.png`;
  await p.getByTestId('files-camera-input').setInputFiles({
    name: photo,
    mimeType: 'image/png',
    buffer: await picture(p, '#f6b0c8', '#6b4fa0'),
  });
  await expect(item(p, photo)).toBeVisible();
  // Nichts ragt über den Rand
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await item(p, photo).getByTestId('file-open').tap();
  const viewer = p.getByTestId('file-viewer');
  await expect(viewer).toHaveAttribute('data-name', photo);
  const cdp = await phone.newCDPSession(p);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  const swipe = async (dx: number, dy: number) => {
    await touch('touchStart', 200, 400);
    for (let i = 1; i <= 5; i++) await touch('touchMove', 200 + (dx * i) / 5, 400 + (dy * i) / 5);
    await touch('touchEnd', 0, 0);
  };
  await swipe(-150, 0);
  await expect(viewer).not.toHaveAttribute('data-name', photo);
  await swipe(150, 0);
  await expect(viewer).toHaveAttribute('data-name', photo);
  await swipe(0, 200);
  await expect(viewer).toBeHidden();

  const box = (await item(p, photo).getByTestId('file-open').boundingBox())!;
  await touch('touchStart', box.x + 60, box.y + 40);
  await expect(p.getByTestId('files-selection')).toContainText('1 ausgewählt');
  await touch('touchEnd', 0, 0);
  await expect(viewer).toBeHidden();
  await phone.close();
});
