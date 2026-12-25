import { expect, test, type Page } from '@playwright/test';

/** Planen: Mein Tag, Schnellerfassung, Kalender-Abo */
const RUN = Date.now().toString(36).slice(-4);
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

test.describe.configure({ mode: 'serial' });

let page: Page;
let ws = '';

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1280, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page = await context.newPage();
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
  ws = new URL(page.url()).pathname.split('/')[2]!;
});
test.afterAll(async () => {
  await page.close();
});

/** Kalendertag in der Zeitzone des Browsers */
const day = (offset: number) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
    Date.now() + offset * 86_400_000,
  );
async function post<T>(path: string, data: object): Promise<T> {
  const res = await page.request.post(`/api${path}`, {
    data,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as T;
}
const item = (title: string) => page.locator(`[data-testid="today-item"][data-title="${title}"]`);

test('Mein Tag: abhaken, verschieben und auf die Zeitleiste ziehen', async () => {
  type Id = { id: string };
  const db = await post<Id>(`/workspaces/${ws}/databases`, {
    scope: 'PRIVATE',
    title: `Planung ${RUN}`,
  });
  const prop = (name: string, type: string) =>
    post<Id>(`/databases/${db.id}/properties`, { name, type });
  const due = await prop('Fällig', 'date');
  await prop('Erledigt', 'checkbox');
  const add = (title: string, start: string) =>
    post<Id>(`/databases/${db.id}/rows`, {
      title: `${title} ${RUN}`,
      values: { [due.id]: { start } },
    });
  await add('Einkaufen', day(0));
  await add('Referat', day(0));
  await add('Altlast', day(-3));

  await page.goto(`/w/${ws}/tools/today`);
  const overdue = page.getByTestId('today-overdue');
  await expect(overdue).toContainText(`Altlast ${RUN}`);
  await expect(page.getByTestId('today-list')).toContainText(`Referat ${RUN}`);

  // Überfälliges auf heute holen, abhaken
  await item(`Altlast ${RUN}`).hover();
  await item(`Altlast ${RUN}`).getByTestId('today-item-menu').click();
  await page.getByTestId('today-move-today').click();
  await expect(page.getByTestId('today-list')).toContainText(`Altlast ${RUN}`);
  await item(`Altlast ${RUN}`).getByTestId('today-check').click();
  await expect(page.getByTestId('today-list')).not.toContainText(`Altlast ${RUN}`);
  await page.getByTestId('today-show-done').click();
  await expect(page.getByTestId('today-done')).toContainText(`Altlast ${RUN}`);

  // Auf die Zeitleiste ziehen: bekommt eine Uhrzeit
  const line = page.getByTestId('today-timeline');
  await line.scrollIntoViewIfNeeded();
  const from = (await item(`Referat ${RUN}`).boundingBox())!;
  const to = (await line.boundingBox())!;
  await page.mouse.move(from.x + 120, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 200, to.y + 150, { steps: 8 });
  await expect(page.getByTestId('today-preview')).toContainText(`Referat ${RUN}`);
  await page.mouse.up();
  const event = page.locator(`[data-testid="today-event"][data-title="Referat ${RUN}"]`);
  await expect(event).toHaveAttribute('data-start', /^\d\d:(00|15|30|45)$/);
  await expect(item(`Referat ${RUN}`).getByTestId('today-time')).toBeVisible();

  // Genau festlegen und nach dem Neuladen noch da
  await item(`Referat ${RUN}`).hover();
  await item(`Referat ${RUN}`).getByTestId('today-item-menu').click();
  await page.getByTestId('today-edit-date').click();
  await page.getByTestId('today-from').fill('14:00');
  await page.getByTestId('today-to').fill('15:30');
  await page.getByTestId('today-date-save').click();
  await expect(event).toHaveAttribute('data-start', '14:00');
  await page.reload();
  await expect(event).toContainText('14:00 – 15:30');

  // Auf morgen, dort in der Tagesansicht, und in der Woche
  await item(`Einkaufen ${RUN}`).hover();
  await item(`Einkaufen ${RUN}`).getByTestId('today-item-menu').click();
  await page.getByTestId('today-move-tomorrow').click();
  await expect(item(`Einkaufen ${RUN}`)).toHaveCount(0);
  await page.getByTestId('today-next').click();
  await expect(page.getByTestId('today-heading')).toHaveAttribute('data-day', day(1));
  await expect(page.getByTestId('today-list')).toContainText(`Einkaufen ${RUN}`);
  await page.getByTestId('today-mode-week').click();
  await expect(page.locator(`[data-testid="today-week-day"][data-day="${day(1)}"]`)).toContainText(
    `Einkaufen ${RUN}`,
  );

  // Klick öffnet die Zeile
  await item(`Einkaufen ${RUN}`).getByTestId('today-open').click();
  await expect(page.getByTestId('row-peek')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('Schnellerfassung: Kürzel, Vorschau, mehrere Zeilen und geteilter Inhalt', async () => {
  await page.goto(`/w/${ws}/tools/today`);
  await expect(page.getByTestId('today-list')).toBeVisible();
  await page.keyboard.press('Control+Shift+Space');
  const box = page.getByTestId('quick-capture');
  const text = page.getByTestId('capture-text');
  await expect(text).toBeFocused();
  await text.fill(`Mathe S. 12 lernen ${RUN} heute 18 Uhr #schule !hoch`);
  await expect(page.getByTestId('capture-title')).toHaveText(`Mathe S. 12 lernen ${RUN}`);
  await expect(page.getByTestId('capture-date')).toHaveText('Heute, 18:00');
  await expect(page.getByTestId('capture-tags')).toHaveText('schule');
  // Angabe im Titel lassen und wieder erkennen
  await page.getByTestId('capture-priority').click();
  await expect(page.getByTestId('capture-title')).toHaveText(`Mathe S. 12 lernen ${RUN} !hoch`);
  await page.getByTestId('capture-restore-priority').click();
  await expect(page.getByTestId('capture-priority')).toHaveText('Hoch');
  await text.press('Enter');
  await expect(box).toHaveCount(0);
  await expect(item(`Mathe S. 12 lernen ${RUN}`).getByTestId('today-time')).toHaveText('18:00');

  // Aus "Mein Tag" mit dem gezeigten Tag, mehrere Zeilen, Fenster bleibt mit Strg+Enter offen
  await page.getByTestId('today-next').click();
  await page.getByTestId('today-add').click();
  await text.fill(`Milch ${RUN}\nBrot ${RUN}`);
  await expect(page.getByTestId('capture-title')).toHaveCount(2);
  await text.press('Control+Enter');
  await expect(text).toHaveValue('');
  await expect(page.getByTestId('capture-target')).toContainText('Aufgaben');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('today-list')).toContainText(`Brot ${RUN}`);
  await expect(page.getByTestId('today-list')).toContainText(`Milch ${RUN}`);

  // Teilen aus einer anderen App und App-Verknüpfungen
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest.share_target.action).toBe('/go/capture');
  expect(manifest.shortcuts).toHaveLength(3);
  await page.goto(
    `/go/capture?title=Artikel+${RUN}&text=${encodeURIComponent('https://example.com/a?b=1')}`,
  );
  await expect(text).toHaveValue(`Artikel ${RUN}`);
  await expect(page.getByTestId('capture-note')).toContainText('https://example.com/a?b=1');
  await expect(page).toHaveURL(new RegExp(`/w/${ws}$`));
  await page.getByTestId('capture-save').click();
  await expect(box).toHaveCount(0);
  await page.goto('/go/today');
  await expect(page.getByTestId('tool-today')).toBeVisible();

  // Auch über die Schnellsuche
  await page.keyboard.press('Control+k');
  await page.keyboard.type('>aufgabe erfassen');
  await page.keyboard.press('Enter');
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
});

test('Kalender-Abo: aus dem Datenbankmenü anlegen, abrufen und widerrufen', async () => {
  type Id = { id: string };
  const db = await post<Id>(`/workspaces/${ws}/databases`, {
    scope: 'PRIVATE',
    title: `Klausuren ${RUN}`,
  });
  const due = await post<Id>(`/databases/${db.id}/properties`, { name: 'Datum', type: 'date' });
  await post(`/databases/${db.id}/rows`, {
    title: `Physik ${RUN}`,
    values: { [due.id]: { start: day(4) } },
  });
  await page.goto(`/w/${ws}/p/${db.id}`);
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByTestId('page-calendar-feed').click();
  const section = page.getByTestId('calendar-feeds');
  await expect(section.getByTestId('calendar-feed-database')).toContainText(`Klausuren ${RUN}`);
  await section.getByTestId('calendar-feed-name').fill(`Handy ${RUN}`);
  await section.getByTestId('calendar-feed-create').click();
  const url = new URL(await section.getByTestId('calendar-feed-url').inputValue());
  expect(url.pathname).toMatch(/^\/api\/calendar\/[\w-]{43}\.ics$/);
  await expect(section.getByTestId('calendar-feed-open')).toHaveAttribute('href', /^webcal:/);

  const ics = await page.request.get(url.pathname);
  expect(ics.headers()['content-type']).toContain('text/calendar');
  expect(await ics.text()).toContain(`SUMMARY:Physik ${RUN}`);

  // Die Adresse gibt es nur einmal
  await page.reload();
  const row = page.locator(`[data-testid="calendar-feed"][data-name="Handy ${RUN}"]`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId('calendar-feed-url')).toHaveCount(0);
  await row.getByTestId('calendar-feed-revoke').click();
  await row.getByTestId('calendar-feed-revoke-confirm').click();
  await expect(row).toHaveCount(0);
  expect((await page.request.get(url.pathname)).status()).toBe(404);
});
