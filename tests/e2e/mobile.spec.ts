import { devices, expect, test, type Page } from '@playwright/test';

/** 1.2: Bedienung auf dem Handy (Touch, kein Drüberfahren). */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7'];
test.use({ ...pixel, locale: 'de-DE' });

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
  await p.waitForURL(/\/w\/[0-9a-f-]+/);
}

/** Langes Drücken mit dem Finger (Touch-Ereignisse über CDP). */
async function longPress(p: Page, x: number, y: number, ms = 700) {
  const cdp = await p.context().newCDPSession(p);
  const point = [{ x, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  await p.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('Seitenmenü per sichtbarem ⋯ und per langem Drücken, Blockmenü im Editor', async ({
  page,
}) => {
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const title = `Handy ${Date.now().toString(36).slice(-5)}`;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title, scope: 'TEAM' },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };

  await page.goto(`/w/${ws}`);
  await page.getByTestId('mobile-menu').tap();
  const item = page.locator(`[data-testid="tree-item"][data-title="${title}"]`);
  await expect(item).toBeVisible();

  // ⋯ ist ohne Drüberfahren sichtbar
  const more = item.getByRole('button', { name: 'Weitere Aktionen' });
  await expect(more).toBeVisible();
  expect(await more.evaluate((el) => getComputedStyle(el.parentElement!).opacity)).toBe('1');

  // Langes Drücken öffnet dasselbe Menü und navigiert nicht (erst nach dem Einblenden messen)
  await item.scrollIntoViewIfNeeded();
  await expect(item).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(400);
  const box = (await item.boundingBox())!;
  await longPress(page, box.x + box.width / 2, box.y + box.height / 2);
  // Auf dem Handy als Blatt von unten, mit dem Seitentitel oben
  const sheet = page.getByTestId('page-item-sheet');
  await expect(sheet).toContainText(title);
  await expect(sheet.getByRole('button', { name: 'In den Papierkorb' })).toBeVisible();
  expect(page.url()).not.toContain(id);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  // Das ⋯ öffnet dasselbe Blatt, Favorit setzen schließt es
  await more.tap();
  await sheet.getByRole('button', { name: 'Zu Favoriten hinzufügen' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('section-favorites')).toContainText(title);

  // Editor: Blockgriff erscheint am Block mit dem Cursor, Antippen öffnet das Blockmenü
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  await page.keyboard.type('Erster Absatz');
  await page.getByTestId('block-menu-trigger').tap();
  await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeVisible();
});

test('Antippen zeigt den gedrückten Zustand auch bei kurzen Taps', async ({ page }) => {
  await login(page);
  const btn = page.getByTestId('mobile-menu');
  await expect(btn).toBeVisible();
  const box = (await btn.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const point = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  await expect(btn).toHaveClass(/jt-tapped/);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // Bleibt kurz sichtbar und verschwindet dann wieder
  await expect(btn).not.toHaveClass(/jt-tapped/, { timeout: 1000 });
});

test('Web-App für den Home-Bildschirm: Manifest, Symbole und iOS-Angaben', async ({ page }) => {
  const res = await page.request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const manifest = (await res.json()) as {
    display: string;
    scope: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest.display).toBe('standalone');
  expect(manifest.scope).toBe('/');
  expect(manifest.icons.map((i) => i.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    const r = await page.request.get(icon.src);
    expect(r.ok(), icon.src).toBe(true);
  }

  await page.goto('/login');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
    'content',
    'yes',
  );
  const touchIcon = page.locator('link[rel="apple-touch-icon"]');
  await expect(touchIcon).toHaveAttribute('sizes', '180x180');
  expect((await page.request.get((await touchIcon.getAttribute('href'))!)).ok()).toBe(true);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /viewport-fit=cover/,
  );
});

test('Handy: Seitenmenü als Blatt von unten, Werkzeugleiste über der Tastatur, Rückgängig', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const title = `Blatt ${Date.now().toString(36).slice(-5)}`;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title, scope: 'TEAM' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);

  // Werkzeugleiste erscheint mit dem Fokus im Editor
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  const toolbar = page.getByTestId('mobile-toolbar');
  await expect(toolbar).toBeVisible();
  await page.keyboard.type('Hallo');
  await page.getByTestId('mobile-toolbar-bold').tap();
  await page.keyboard.type(' fett');
  await expect(editor.locator('strong')).toHaveText('fett');
  await expect(editor).toBeFocused();
  await page.getByTestId('mobile-toolbar-done').tap();
  await expect(toolbar).toHaveCount(0);

  // ⋯ öffnet das Blatt mit Gruppen, Schalter und Rückgängig
  await page.getByTestId('page-menu-sheet-trigger').tap();
  const sheet = page.getByTestId('page-sheet');
  await expect(sheet.getByRole('dialog')).toBeVisible();
  await expect(sheet).toContainText('In den Papierkorb');
  await expect(sheet).toContainText('Verschieben nach');
  await sheet.getByTestId('sheet-smallText').tap();
  await expect(sheet.getByTestId('sheet-smallText')).toBeChecked();
  await sheet.getByTestId('sheet-undo').tap();
  await expect(editor).not.toContainText('fett');
  // Das Blatt bleibt offen, Wiederherstellen holt den Text zurück
  await sheet.getByTestId('sheet-redo').tap();
  await expect(editor).toContainText('fett');
  await sheet.getByTestId('sheet-undo').tap();
  await expect(editor).not.toContainText('fett');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  // Wischen nach unten schließt das Blatt
  await page.getByTestId('page-menu-sheet-trigger').tap();
  const handle = page.getByTestId('sheet-handle');
  // Erst messen, wenn das Blatt fertig hereingeglitten ist
  await expect
    .poll(() => handle.evaluate((el) => el.closest('[role="dialog"]')!.getAnimations().length))
    .toBe(0);
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 200, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('page-sheet')).toHaveCount(0);
});

test('Handy: Suchfeld im Icon-Menü öffnet die Tastatur erst beim Antippen', async ({ page }) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: {
      title: `Tastatur ${Date.now().toString(36).slice(-5)}`,
      scope: 'PRIVATE',
      icon: { type: 'emoji', value: '🚀' },
    },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  await page.getByTestId('page-icon').tap();
  await expect(page.getByTestId('icon-picker')).toBeVisible();
  const search = page.getByTestId('icon-search');
  await expect(search).toBeVisible();
  await expect(search).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');
  await search.tap();
  await expect(search).toBeFocused();

  // Antippen außerhalb (unten im Editor) schließt nur das Menü, ohne Fokus darunter
  const vp = page.viewportSize()!;
  await page.touchscreen.tap(vp.width / 2, vp.height - 60);
  await expect(page.getByTestId('icon-picker')).toBeHidden();
  expect(
    await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return !!a && (a.tagName === 'INPUT' || a.isContentEditable);
    }),
  ).toBe(false);
});

test('Handy: Drei-Punkte-Menü auch bei „Kürzlich verwendet“', async ({ page }) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Zuletzt ${Date.now().toString(36).slice(-5)}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  // Besuch zählt für „Kürzlich verwendet“, danach neu laden
  await page.goto(`/w/${ws}/p/${id}`);
  await expect(page.getByTestId('page-title')).toBeVisible();
  await page.goto(`/w/${ws}`);
  await page.getByTestId('mobile-menu').tap();
  const item = page.getByTestId('section-recent').getByTestId('section-item').first();
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: 'Weitere Aktionen' }).tap();
  await expect(page.getByTestId('page-item-sheet')).toBeVisible();
  // 1.3.9: Das Blatt gleitet von unten herein
  expect(
    await page
      .getByTestId('page-item-sheet')
      .getByRole('dialog')
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('jt-sheet-in');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('page-item-sheet')).toHaveCount(0);

  // 1.3.9: Langes Drücken öffnet dasselbe Blatt, wie im Seitenbaum
  const box = (await item.getByRole('link').boundingBox())!;
  await longPress(page, box.x + 20, box.y + box.height / 2);
  await expect(page.getByTestId('page-item-sheet')).toBeVisible();
});

test('Handy: Antippen in der Datenbank öffnet keine Tastatur', async ({ page }) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`/api${path}`, { data });
    expect(res.ok()).toBe(true);
    return (await res.json()) as { id: string };
  };
  const d = await post(`/workspaces/${ws}/databases`, { title: 'Tippen', scope: 'TEAM' });
  await post(`/databases/${d.id}/rows`, {});
  await page.goto(`/w/${ws}/p/${d.id}`);
  const typing = () =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return (
        !!a &&
        (a.matches('input[type="search"], input[type="text"], input:not([type]), textarea') ||
          a.isContentEditable)
      );
    });

  // Suchfeld offen (Tastatur), Antippen des Auswahlkästchens schließt sie und wählt die Zeile
  await page.getByTestId('search-button').tap();
  await expect(page.getByTestId('database-search')).toBeFocused();
  const select = page.getByTestId('row-select').first();
  await select.tap();
  await expect(select).toBeChecked();
  expect(await typing()).toBe(false);

  // Filter-Icon: Leiste mit aktivem Filter ein- und ausklappen
  const filter = page.getByTestId('filter-button');
  await filter.tap();
  await page.getByTestId('add-filter').tap();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('filter-chips')).toBeVisible();
  await filter.tap();
  await expect(page.getByTestId('filter-chips')).toHaveCount(0);
  await expect(filter).toHaveAttribute('data-chips', 'hidden');
  await filter.tap();
  await expect(page.getByTestId('filter-chips')).toBeVisible();
  expect(await typing()).toBe(false);
});

test('Tablet: Antippen in einer Inline-Datenbank öffnet keine Tastatur und markiert nichts', async ({
  page,
}) => {
  // Querformat wie auf dem iPad, damit alle Ansichten als Reiter sichtbar sind
  await page.setViewportSize({ width: 1024, height: 768 });
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Inline ${Date.now().toString(36).slice(-5)}`, scope: 'TEAM' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  await page.keyboard.type('Liste');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/datenbank');
  await expect(page.getByTestId('slash-menu')).toContainText('Datenbank');
  await page.keyboard.press('Enter');
  const db = page.locator('.jt-editor [data-testid="database-view"]');
  await expect(db).toBeVisible();
  await db.getByTestId('add-row').tap();
  await expect(db.getByTestId('row-select')).toHaveCount(1);
  // Zweite Ansicht anlegen, damit es etwas zum Wechseln gibt
  await db.getByTestId('add-view').tap();
  await page.getByTestId('add-view-type').filter({ hasText: 'Board' }).tap();
  await expect(db.getByTestId('view-tab')).toHaveCount(2);

  const editorFocused = () => page.evaluate(() => !!document.activeElement?.closest('.jt-editor'));
  const marked = page.locator(
    '.jt-editor .ProseMirror-selectednode, .jt-editor .jt-block-selected',
  );

  // Wie auf dem Tablet: Der Editor hat noch den Fokus (Tastatur gerade geschlossen)
  await editor.locator('p', { hasText: 'Liste' }).tap();
  expect(await editorFocused()).toBe(true);
  // Ansicht wechseln: kein Fokus im Editor, keine Werkzeugleiste, nichts markiert
  await db.getByTestId('view-tab').first().tap();
  await expect(db.getByTestId('view-tab').first()).toHaveAttribute('aria-selected', 'true');
  expect(await editorFocused()).toBe(false);
  await expect(page.getByTestId('mobile-toolbar')).toHaveCount(0);
  await expect(marked).toHaveCount(0);
  await db.getByTestId('view-tab').nth(1).tap();
  await expect(db.getByTestId('view-tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  expect(await editorFocused()).toBe(false);
  await expect(marked).toHaveCount(0);
  // Danach ist der Editor wieder bearbeitbar
  await expect(page.locator('.jt-editor').first()).toHaveAttribute('contenteditable', 'true');
});

test('Handy: Ansichts-Reiter in eigener Zeile, Name scrollt in der Tabelle mit', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`/api${path}`, { data });
    expect(res.ok()).toBe(true);
    return (await res.json()) as { id: string };
  };
  const d = await post(`/workspaces/${ws}/databases`, {
    title: `Schmal ${Date.now().toString(36).slice(-5)}`,
    scope: 'TEAM',
  });
  for (const name of ['Fach', 'Art', 'Notiz'])
    await post(`/databases/${d.id}/properties`, { name, type: 'text' });
  await post(`/databases/${d.id}/properties`, { name: 'Datum', type: 'date' });
  await post(`/databases/${d.id}/rows`, { title: 'Deutschland Topographie Test' });
  for (const [type, name] of [
    ['board', 'Board'],
    ['calendar', 'Kalender'],
    ['list', 'Liste'],
  ] as const)
    await post(`/databases/${d.id}/views`, { name, type });
  await page.goto(`/w/${ws}/p/${d.id}`);

  // Reiter und Knöpfe überlappen nicht: Die Reiter stehen über der Werkzeugleiste
  const tab = page.getByTestId('view-tab').first();
  await expect(tab).toBeVisible();
  const tabBox = (await tab.boundingBox())!;
  const filterBox = (await page.getByTestId('filter-button').boundingBox())!;
  expect(tabBox.y + tabBox.height).toBeLessThanOrEqual(filterBox.y + 1);
  expect(tabBox.width).toBeGreaterThan(60);

  // Name und Auswahlkästchen kleben nicht fest, sondern wandern beim Wischen mit
  const title = page.getByTestId('table-row').first().getByText('Deutschland Topographie Test');
  const before = (await title.boundingBox())!.x;
  await page
    .getByTestId('table-row')
    .first()
    .evaluate((el) => {
      let x: HTMLElement | null = el;
      while (
        x &&
        !(x.scrollWidth > x.clientWidth + 5 && getComputedStyle(x).overflowX !== 'visible')
      )
        x = x.parentElement;
      x!.scrollLeft = 150;
    });
  await expect.poll(async () => (await title.boundingBox())!.x).toBeLessThan(before - 100);
  // Öffnen zeigt auf Touch nur das Symbol
  await expect(page.getByTestId('open-row').first()).toHaveAccessibleName('Öffnen');
  expect((await page.getByTestId('open-row').first().boundingBox())!.width).toBeLessThan(40);
});

test('Handy: To-do-Kästchen antippen hakt ab, ohne Tastatur', async ({ page }) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Einkauf ${Date.now().toString(36).slice(-5)}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  await page.keyboard.type('[] Tomaten');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Erbsen');
  const items = editor.locator('li[data-checked]');
  await expect(items).toHaveCount(2);
  // Die Tastatur ginge nur mit Fokus in bearbeitbarem Text auf
  const editorFocused = () =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return a?.isContentEditable === true ? a.outerHTML.slice(0, 80) : false;
    });

  // Mit offener Tastatur (Fokus im Editor): Antippen hakt ab und teilt nichts
  await items.nth(0).locator('label').tap();
  await expect(items.nth(0)).toHaveAttribute('data-checked', 'true');
  await expect(items).toHaveCount(2);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // Ohne Fokus: Antippen hakt ab und wieder aus, die Tastatur bleibt zu
  await items.nth(1).locator('label').tap();
  await expect(items.nth(1)).toHaveAttribute('data-checked', 'true');
  await expect(items.nth(1).locator('input')).toBeChecked();
  await items.nth(1).locator('label').tap();
  await expect(items.nth(1)).toHaveAttribute('data-checked', 'false');
  expect(await editorFocused()).toBe(false);

  // 1.3.12: Die Berührung selbst schaltet um; Safari schickt danach keine Mausereignisse, die
  // den Editor fokussieren (Tastatur mit der alten Schreibmarke)
  await page.evaluate(() => {
    const w = window as unknown as { mouse: number };
    w.mouse = 0;
    for (const t of ['mousedown', 'click']) document.addEventListener(t, () => w.mouse++, true);
  });
  await items.nth(1).locator('label').tap();
  await expect(items.nth(1)).toHaveAttribute('data-checked', 'true');
  expect(await page.evaluate(() => (window as unknown as { mouse: number }).mouse)).toBe(0);
  expect(await editorFocused()).toBe(false);
  await items.nth(1).locator('label').tap();
  await expect(items.nth(1)).toHaveAttribute('data-checked', 'false');
  await expect(editor).toContainText('Tomaten');
  await expect(editor).toContainText('Erbsen');
});

test('Tablet: Tastatur über ihre eigene Taste schließen, danach öffnet ein Tippen sie wieder', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Tastatur ${Date.now().toString(36).slice(-5)}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  const toolbar = page.getByTestId('mobile-toolbar');
  // Bildschirmtastatur nachspielen: der sichtbare Bereich wird kleiner bzw. wieder groß
  const keyboard = (px: number) =>
    page.evaluate((h) => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, 'height', {
        configurable: true,
        get: () => window.innerHeight - h,
      });
      vv.dispatchEvent(new Event('resize'));
    }, px);

  await editor.tap();
  await page.keyboard.type('Hallo');
  await keyboard(300);
  await expect(toolbar).toBeVisible();
  expect(await toolbar.evaluate((el) => el.style.bottom)).toBe('300px');

  // Tastatur zu, ohne dass der Browser den Fokus wegnimmt: der Editor gibt ihn selbst ab
  await keyboard(0);
  await expect(toolbar).toHaveCount(0);
  await expect(editor).not.toBeFocused();

  // Ein Tippen reicht, um wieder zu schreiben
  await editor.tap();
  await expect(editor).toBeFocused();
  await expect(toolbar).toBeVisible();
  await page.keyboard.type(' Welt');
  await expect(editor).toContainText('Hallo Welt');
});

test('Handy: Tastatur bleibt beim Schreiben offen, auch wenn iOS den sichtbaren Bereich verschiebt', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Schreiben ${Date.now().toString(36).slice(-5)}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  const toolbar = page.getByTestId('mobile-toolbar');
  // Tastatur offen (300 px) und sichtbarer Bereich um "pan" px nach unten geschoben, wie iOS
  // es beim Scrollen der Schreibmarke über die Tastatur macht
  const viewport = (keyboardPx: number, pan: number) =>
    page.evaluate(
      ([h, top]) => {
        const vv = window.visualViewport!;
        Object.defineProperty(vv, 'height', {
          configurable: true,
          get: () => window.innerHeight - h!,
        });
        Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => top! });
        vv.dispatchEvent(new Event('resize'));
        vv.dispatchEvent(new Event('scroll'));
      },
      [keyboardPx, pan],
    );

  await editor.tap();
  await page.keyboard.type('# Überschrift');
  await viewport(300, 0);
  await expect(toolbar).toBeVisible();
  // Verschieben ist kein Schließen: Fokus und Leiste bleiben
  await viewport(300, 300);
  await expect(editor).toBeFocused();
  await expect(toolbar).toBeVisible();
  expect(await toolbar.evaluate((el) => el.style.bottom)).toBe('0px');
  // Enter in der Überschrift: neue Zeile darunter, weiter schreiben
  await page.keyboard.press('Enter');
  await viewport(300, 340);
  await page.keyboard.type('Text darunter');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(editor).toBeFocused();
  await expect(editor.locator('h1')).toHaveText('Überschrift');
  await expect(editor.locator('p').filter({ hasText: 'Text darunt' })).toHaveCount(1);
  // Wirklich geschlossen (sichtbarer Bereich wieder voll hoch): Fokus geht weg wie bisher
  await viewport(0, 0);
  await expect(editor).not.toBeFocused();
});

test('Tablet: Antippen eines To-dos zeichnet es nicht neu, Tastatur öffnet mit einem Tipp', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Neuzeichnen ${Date.now().toString(36).slice(-5)}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  await page.keyboard.type('[] Tomaten');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Erbsen');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // iOS verliert den Tipp, wenn das getippte Element währenddessen ersetzt wird
  const item = editor.locator('li[data-checked]').nth(1);
  await item.evaluate((li) => {
    (window as unknown as { tapped: Element }).tapped = li.querySelector('label')!;
  });
  await page.evaluate(() => {
    const w = window as unknown as { tapped: Element; replaced: boolean };
    w.replaced = false;
    document.addEventListener('pointerup', () => (w.replaced ||= !w.tapped.isConnected), true);
  });
  await item.locator('label').tap();
  await expect(item).toHaveAttribute('data-checked', 'true');
  expect(await page.evaluate(() => (window as unknown as { replaced: boolean }).replaced)).toBe(
    false,
  );

  // Etwas neben dem Kästchen getippt trifft es trotzdem
  const box = (await item.locator('input').boundingBox())!;
  await page.touchscreen.tap(box.x + box.width + 4, box.y + box.height / 2);
  await expect(item).toHaveAttribute('data-checked', 'false');

  // Fokus geblieben, obwohl die Tastatur zu ist (wie auf dem iPad): der Tipp holt ihn neu
  const keyboard = (px: number) =>
    page.evaluate((h) => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, 'height', {
        configurable: true,
        get: () => window.innerHeight - h,
      });
      vv.dispatchEvent(new Event('resize'));
    }, px);
  await editor.locator('p').first().tap();
  await keyboard(300);
  await keyboard(0);
  await page.evaluate(() => {
    const ed = document.querySelector<HTMLElement>('.jt-editor')!;
    ed.focus();
    const w = window as unknown as { focusCount: number };
    w.focusCount = 0;
    ed.addEventListener('focus', () => w.focusCount++);
  });
  await editor.locator('p').first().tap();
  await expect(editor).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { focusCount: number }).focusCount)).toBe(
    1,
  );
});

test('Handy: Toggle-Pfeil ohne Tastatur, + und @ der Werkzeugleiste auch nach einem Wort', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Toggle ${Date.now().toString(36).slice(-5)}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.jt-editor[contenteditable="true"]');
  await editor.tap();
  await page.keyboard.type('Hallo');
  // + fügt nach einem Wort ein Leerzeichen ein, damit das Menü aufgeht
  await page.getByTestId('mobile-toolbar-insert').tap();
  await expect(page.getByTestId('slash-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('slash-menu')).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(editor).toHaveText('Hallo');
  await page.getByTestId('mobile-toolbar-mention').tap();
  await expect(page.getByTestId('mention-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');

  // Toggle mit Inhalt, dann ohne Fokus den Pfeil antippen
  await page.keyboard.press('Enter');
  await page.keyboard.type('> Mehr');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Inhalt');
  const toggle = editor.locator('.jt-toggle').first();
  await expect(toggle).toHaveClass(/is-open/);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await toggle.locator(':scope > button').tap();
  await expect(toggle).not.toHaveClass(/is-open/);
  expect(await page.evaluate(() => document.activeElement?.closest('.jt-editor') != null)).toBe(
    false,
  );
  await toggle.locator(':scope > button').tap();
  await expect(toggle).toHaveClass(/is-open/);
  await expect(editor).toContainText('Inhalt');
});

test('Handy: Suche in der Datenbank, Zeilen-Griff, Kommentare, Verschieben und Umbenennen', async ({
  page,
}) => {
  await login(page);
  const ws = new URL(page.url()).pathname.split('/')[2]!;
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`/api${path}`, { data });
    expect(res.ok()).toBe(true);
    return (await res.json()) as { id: string };
  };
  const vw = page.viewportSize()!.width;
  const d = await post(`/workspaces/${ws}/databases`, { title: 'Schmal', scope: 'TEAM' });
  await post(`/databases/${d.id}/rows`, {});
  await page.goto(`/w/${ws}/p/${d.id}`);

  // Das offene Suchfeld schiebt "Neu" nicht aus dem Bild, die Seite scrollt nicht seitlich
  await page.getByTestId('search-button').tap();
  await expect(page.getByTestId('database-search')).toBeVisible();
  const newRow = page.getByTestId('new-row-menu').first();
  const nb = (await newRow.boundingBox())!;
  expect(nb.x + nb.width).toBeLessThanOrEqual(vw);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw);
  // Zeilen-Griff ist ohne Drüberfahren sichtbar
  const handle = page.getByTestId('row-handle').first();
  expect(Number(await handle.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0);

  // Kommentare nehmen auf dem Handy den ganzen Bildschirm ein
  const title = `Schieben ${Date.now().toString(36).slice(-5)}`;
  const p = await post(`/workspaces/${ws}/pages`, { title, scope: 'PRIVATE' });
  await page.goto(`/w/${ws}/p/${p.id}`);
  await page.getByTestId('comments-toggle').tap();
  const panel = page.getByTestId('comments-panel');
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())!.width).toBeGreaterThanOrEqual(vw - 1);
  await panel.getByRole('button', { name: 'Schließen' }).tap();
  await expect(panel).toHaveCount(0);

  // Verschieben: Auswahl ohne Tastatur und mit passendem Hinweis
  await page.getByTestId('page-menu-sheet-trigger').tap();
  await page.getByTestId('sheet-move-to').tap();
  const input = page.getByTestId('quick-search-input');
  await expect(input).toBeVisible();
  await expect(input).toHaveAttribute('placeholder', 'Zielseite suchen …');
  await expect(input).not.toBeFocused();
  await page.keyboard.press('Escape');

  // Umbenennen auch unter „Kürzlich verwendet“
  await page.goto(`/w/${ws}`);
  await page.getByTestId('mobile-menu').tap();
  const item = page
    .getByTestId('section-recent')
    .getByTestId('section-item')
    .filter({ hasText: title });
  await item.getByRole('button', { name: 'Weitere Aktionen' }).tap();
  await page.getByTestId('page-item-rename').tap();
  // Das Eingabefeld ersetzt den Titel (der Eintrag hat dann keinen Text mehr)
  const rename = page.getByTestId('section-recent').getByTestId('tree-rename');
  await expect(rename).toBeVisible();
  await rename.fill(`${title} neu`);
  await rename.press('Enter');
  await expect(page.getByTestId('section-recent')).toContainText(`${title} neu`);
});
