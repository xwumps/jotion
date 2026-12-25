import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';

/** Whiteboards: zeichnen, Zettel, verbinden, neu laden, gleichzeitig mit einer zweiten Person */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36).slice(-4);
const MEMBER = {
  name: `Toni${RUN}`,
  email: `toni-${RUN}@example.com`,
  password: 'noch-ein-sicheres-passwort',
};
const ctxOptions = {
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
  viewport: { width: 1400, height: 900 },
};

test.describe.configure({ mode: 'serial' });

let owner: Page;
let member: Page;
let ws = '';
let memberId = '';
let boardUrl = '';
const NAME = `Ideen ${RUN}`;

async function login(browser: Browser): Promise<Page> {
  const page = await browser.newPage(ctxOptions);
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
  return page;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function api<T = any>(p: Page, method: string, path: string, body?: unknown): Promise<T> {
  return p.evaluate(
    async ({ method, path, body }) => {
      const res = await fetch(`/api${path}`, {
        method,
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
      return res.status === 204 ? null : res.json();
    },
    { method, path, body },
  ) as Promise<T>;
}

const board = (p: Page) => p.getByTestId('board');
const els = (p: Page, type?: string) =>
  board(p).locator(type ? `[data-el][data-type="${type}"]` : '[data-el]');
const saved = (p: Page) =>
  expect(p.getByTestId('save-status')).toHaveAttribute('data-state', 'saved');

/** Maus auf Punkte der Fläche (relativ zu ihrer Ecke) ziehen */
async function drag(p: Page, points: [number, number][], steps = 6) {
  const box = (await board(p).boundingBox())!;
  const [first, ...rest] = points;
  await p.mouse.move(box.x + first![0], box.y + first![1]);
  await p.mouse.down();
  for (const [x, y] of rest) await p.mouse.move(box.x + x, box.y + y, { steps });
  await p.mouse.up();
}
async function click(p: Page, x: number, y: number) {
  await drag(p, [[x, y]]);
}

test.beforeAll(async ({ browser }) => {
  owner = await login(browser);
  ws = new URL(owner.url()).pathname.split('/')[2]!;
  const inv = await api(owner, 'POST', `/workspaces/${ws}/invitations`, { role: 'MEMBER' });
  const token = new URL(inv.url).pathname.split('/').pop()!;
  member = await browser.newPage(ctxOptions);
  await member.goto('/login');
  await api(member, 'POST', '/auth/register', { token, ...MEMBER });
  memberId = (await api(member, 'GET', '/auth/me')).user.id;
});
test.afterAll(async () => {
  await owner.close();
  await member.close();
});

test('neues Whiteboard: zeichnen, Zettel, Form, Pfeil und neu laden', async () => {
  await owner.goto(`/w/${ws}/tools/boards`);
  await owner.getByTestId('boards-new').click();
  await owner.waitForURL(/\/p\/[0-9a-f-]+$/);
  boardUrl = owner.url();
  await expect(board(owner)).toHaveAttribute('data-count', '0');
  await owner.getByTestId('board-title').fill(NAME);
  await owner.getByTestId('board-title').press('Enter');

  // Stift bleibt nach dem Strich gewählt
  await board(owner).press('p');
  await drag(owner, [
    [200, 200],
    [260, 140],
    [320, 220],
    [380, 150],
  ]);
  await drag(owner, [
    [200, 260],
    [380, 260],
  ]);
  await expect(els(owner, 'pen')).toHaveCount(2);

  await owner.keyboard.press('n');
  await click(owner, 600, 300);
  await owner.getByTestId('board-text-input').fill('Photosynthese');
  await owner.keyboard.press('Escape');
  await expect(els(owner, 'note')).toContainText('Photosynthese');

  await owner.keyboard.press('o');
  await drag(owner, [
    [900, 200],
    [1080, 320],
  ]);
  await expect(els(owner, 'shape')).toHaveCount(1);

  // Pfeil von Zettel zu Ellipse haftet und folgt dem Zettel
  await owner.keyboard.press('a');
  await drag(owner, [
    [600, 300],
    [990, 260],
  ]);
  const arrow = els(owner, 'line').locator('path').first();
  const before = await arrow.getAttribute('d');
  await owner.keyboard.press('Escape');
  await drag(owner, [
    [600, 300],
    [600, 480],
  ]);
  await expect(arrow).not.toHaveAttribute('d', before!);
  const after = (await arrow.getAttribute('d'))!;

  await saved(owner);
  await owner.reload();
  await expect(els(owner)).toHaveCount(5);
  await expect(els(owner, 'note')).toContainText('Photosynthese');
  await expect(els(owner, 'line').locator('path').first()).toHaveAttribute('d', after);
  await expect(owner.getByTestId('board-title')).toHaveValue(NAME);
});

test('Rückgängig, Duplizieren, Farbe, Löschen und verbundener Zettel', async () => {
  await click(owner, 600, 480);
  await expect(owner.getByTestId('board-context')).toBeVisible();
  await owner.getByTestId('board-duplicate').click();
  await expect(els(owner, 'note')).toHaveCount(2);
  await owner.keyboard.press('Control+z');
  await expect(els(owner, 'note')).toHaveCount(1);
  await owner.keyboard.press('Control+Shift+z');
  await expect(els(owner, 'note')).toHaveCount(2);
  await owner.getByTestId('board-undo').click();
  await expect(els(owner, 'note')).toHaveCount(1);

  await click(owner, 600, 480);
  await owner.getByTestId('board-color').click();
  await owner.getByTestId('board-color-green').click();
  await expect(els(owner, 'note').locator('rect').nth(1)).toHaveAttribute('fill', /green/);
  await owner.keyboard.press('Escape');

  // Punkt neben dem Zettel legt einen verbundenen an
  await click(owner, 560, 480);
  await owner.getByTestId('board-add-s').click();
  await owner.getByTestId('board-text-input').fill('Zucker');
  await owner.keyboard.press('Escape');
  await expect(els(owner, 'note')).toHaveCount(2);
  await expect(els(owner, 'line')).toHaveCount(2);
  await owner.keyboard.press('Delete');
  await expect(els(owner, 'note')).toHaveCount(1);
  // Die Linie bleibt stehen, ein Radierer nimmt sie weg
  await expect(els(owner, 'line')).toHaveCount(2);
  await owner.keyboard.press('Control+z');
  await expect(els(owner, 'note')).toHaveCount(2);
  await owner.keyboard.press('e');
  await drag(owner, [
    [190, 250],
    [230, 270],
  ]);
  await expect(els(owner, 'pen')).toHaveCount(1);
  await owner.keyboard.press('v');
  await saved(owner);
});

test('zweite Person: nur ansehen, dann live mitzeichnen', async () => {
  const pageId = boardUrl.split('/').pop()!;
  await api(owner, 'PUT', `/pages/${pageId}/permissions`, { userId: memberId, level: 'view' });
  await member.goto(boardUrl);
  await expect(els(member, 'note').first()).toBeVisible();
  await expect(member.getByTestId('board-toolbar')).toHaveCount(0);
  const count = Number(await board(owner).getAttribute('data-count'));

  await api(owner, 'PUT', `/pages/${pageId}/permissions`, { userId: memberId, level: 'edit' });
  await member.reload();
  await expect(member.getByTestId('board-toolbar')).toBeVisible();
  await member.getByTestId('board-tool-note').click();
  await click(member, 300, 520);
  await member.getByTestId('board-text-input').fill('Von Toni');
  await expect(owner.getByTestId('board-cursor')).toHaveAttribute('data-name', MEMBER.name);
  await expect(els(owner).filter({ hasText: 'Von Toni' })).toBeVisible();
  await expect(board(owner)).toHaveAttribute('data-count', String(count + 1));
  await member.keyboard.press('Escape');
  await saved(member);
});

test('Vorlage, Seitenkarte, Export und Übersicht', async () => {
  const target = await api(owner, 'POST', `/workspaces/${ws}/pages`, { title: `Bio ${RUN}` });
  await owner.goto(`/w/${ws}/tools/boards`);
  await expect(
    owner.getByTestId('boards-card').filter({ hasText: NAME }).getByTestId('board-picture'),
  ).toBeVisible();
  await owner.getByTestId('boards-template-mindmap').click();
  await owner.waitForURL(/\/p\/[0-9a-f-]+$/);
  await expect(els(owner, 'shape')).toHaveCount(13);
  await expect(els(owner, 'line')).toHaveCount(12);

  await owner.getByTestId('board-insert').click();
  await owner.getByTestId('board-insert-page').click();
  await owner.getByTestId('quick-search-input').fill(`Bio ${RUN}`);
  await owner
    .getByTestId('quick-search-result')
    .filter({ hasText: `Bio ${RUN}` })
    .first()
    .click();
  await expect(els(owner, 'page')).toContainText(`Bio ${RUN}`);

  // Bild hochladen; im Export steckt es als Daten, nicht als Adresse
  const png = await owner.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 40;
    c.getContext('2d')!.fillRect(0, 0, 40, 40);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await owner.getByTestId('board-file').setInputFiles({
    name: 'bild.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(els(owner, 'image')).toHaveCount(1);
  await owner.keyboard.press('Escape');

  for (const format of ['png', 'svg'] as const) {
    const file = owner.waitForEvent('download', { timeout: 8000 });
    await owner.getByTestId('board-export').click();
    await owner.getByTestId(`board-export-${format}`).click();
    const done = await file;
    expect(done.suggestedFilename()).toBe(`Mindmap.${format}`);
    const content = readFileSync(await done.path());
    if (format === 'png') expect(content.subarray(1, 4).toString()).toBe('PNG');
    else {
      expect(content.toString()).toContain('data:image/');
      expect(content.toString()).not.toMatch(/var\(--|\/api\/files/);
    }
  }
  // Das Bild liegt mittig über der Karte: wieder zurücknehmen
  await owner.keyboard.press('Control+z');
  await expect(els(owner, 'image')).toHaveCount(0);
  await els(owner, 'page').click({ timeout: 5000 });
  await owner.getByTestId('board-open-page').click();
  await owner.waitForURL(new RegExp(target.id));
});
