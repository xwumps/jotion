import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

/**
 * Phase 5: Board, Liste, Galerie, Kalender und Zeitleiste im Browser.
 * Daten werden über die API (fetch im Browser, gleiche Sitzung) angelegt, bedient wird die Oberfläche.
 * Läuft eigenständig (richtet Jotion ein) oder nach den anderen Specs (meldet sich an).
 */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};

test.describe.configure({ mode: 'serial' });

let page: Page;
let ws = '';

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
  return new URL(p.url()).pathname.split('/')[2]!;
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  ws = await login(page);
});
test.afterAll(async () => {
  await page.close();
});

/** API-Aufruf aus dem Browser (gleiche Sitzung und gleicher Origin). */
async function api<T = any>(method: string, path: string, body?: unknown, p = page): Promise<T> {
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

interface Option {
  id: string;
  name: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Heute im Browser-Zeitraum (Europe/Berlin), nicht in der Zeitzone des Testrechners */
function berlinToday(): Date {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' })
    .format(new Date())
    .split('-')
    .map(Number);
  return new Date(y!, m! - 1, d!);
}

function dayIn(offset: number): string {
  const d = berlinToday();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Datenbank mit Status, Datum und Zahl sowie einigen Zeilen. */
async function setupDb(title: string) {
  const d = await api('POST', `/workspaces/${ws}/databases`, { scope: 'TEAM', title });
  const status = await api('POST', `/databases/${d.id}/properties`, {
    name: 'Status',
    type: 'status',
  });
  const date = await api('POST', `/databases/${d.id}/properties`, { name: 'Fällig', type: 'date' });
  const points = await api('POST', `/databases/${d.id}/properties`, {
    name: 'Punkte',
    type: 'number',
  });
  const [todo, doing, done] = status.config.options as Option[];
  // Mitte des Monats, damit Kalender und Zeitleiste die Einträge sicher zeigen
  const mid = `${dayIn(0).slice(0, 7)}-14`;
  const rows: Record<string, { id: string }> = {};
  for (const [t, s, p] of [
    ['Einkaufen', todo, 3],
    ['Steuer', todo, 5],
    ['Urlaub planen', doing, 8],
  ] as const)
    rows[t] = await api('POST', `/databases/${d.id}/rows`, {
      title: t,
      values: {
        [status.id]: s!.id,
        [points.id]: p,
        ...(t === 'Steuer' ? { [date.id]: { start: mid } } : {}),
        ...(t === 'Urlaub planen'
          ? { [date.id]: { start: mid, end: `${mid.slice(0, 8)}16` } }
          : {}),
      },
    });
  return { d, status, date, points, todo: todo!, doing: doing!, done: done!, rows, mid };
}

async function openDb(id: string, p = page) {
  await p.goto(`/w/${ws}/p/${id}`);
  await expect(p.getByTestId('database-view')).toBeVisible();
}

async function addView(layout: string) {
  await page.getByTestId('add-view').click();
  await page.locator(`[data-testid="add-view-type"][data-layout="${layout}"]`).click();
}

const column = (key: string, p = page) =>
  p.locator(`[data-testid="board-column"][data-group="${key}"]`).first();
const head = (key: string, p = page) =>
  p.locator(`[data-testid="board-column-head"][data-group="${key}"]`);

/** Ziehen mit der Maus in kleinen Schritten (dnd-kit braucht Bewegung nach dem Drücken). */
async function dragTo(source: Locator, target: Locator, yOffset = 0.5, p = page) {
  // Wie ein Mensch: erst das Ziel sichtbar machen. Sonst landet der Zeiger außerhalb des
  // Fensters und das Ergebnis hängt vom automatischen Scrollen beim Ziehen ab.
  await target.scrollIntoViewIfNeeded();
  await source.scrollIntoViewIfNeeded();
  const a = (await source.boundingBox())!;
  const b = (await target.boundingBox())!;
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 4 });
  await p.mouse.move(b.x + b.width / 2, b.y + b.height * yOffset, { steps: 12 });
  await p.mouse.move(b.x + b.width / 2, b.y + b.height * yOffset + 2, { steps: 2 });
  await p.mouse.up();
}

test('Board: Spalte „Kein Wert“ ist ausgeblendet, bis man sie einschaltet', async () => {
  const s = await setupDb('Board ohne Leer-Spalte');
  await openDb(s.d.id);
  await addView('board');
  await expect(head(s.todo.id)).toBeVisible();
  await expect(head('__empty__')).toHaveCount(0);
  await expect(page.getByTestId('hidden-groups')).toHaveCount(0);
  await page.getByTestId('view-settings').click();
  await page.getByTestId('opt-show-no-value-groupBy').click();
  await page.keyboard.press('Escape');
  await expect(head('__empty__')).toBeVisible();
  // Umbenennen gilt nur für diese Ansicht
  await head('__empty__').hover();
  await head('__empty__').getByTestId('column-menu').click();
  await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
  await page.getByRole('textbox', { name: 'Umbenennen' }).fill('Ohne Status');
  await page.keyboard.press('Enter');
  await expect(head('__empty__')).toContainText('Ohne Status');
  await page.reload();
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(head('__empty__')).toContainText('Ohne Status');
  // Über das Spaltenmenü wieder ausblenden
  await head('__empty__').hover();
  await head('__empty__').getByTestId('column-menu').click();
  await page.getByRole('menuitem', { name: 'Gruppe ausblenden' }).click();
  await expect(head('__empty__')).toHaveCount(0);
});

test('Board: Spalten nach Status, Ziehen zwischen Spalten, zweiter Client sieht es live', async ({
  browser,
}: {
  browser: Browser;
}) => {
  const s = await setupDb('Aufgaben-Board');
  await openDb(s.d.id);
  await addView('board');
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(head(s.todo.id).getByTestId('column-count')).toHaveText('2');
  await expect(head(s.doing.id).getByTestId('column-count')).toHaveText('1');
  await expect(head(s.done.id).getByTestId('column-count')).toHaveText('0');
  await expect(column(s.todo.id).getByTestId('card')).toHaveText(['Einkaufen', 'Steuer']);

  // Zweiter Client auf derselben Datenbank
  const ctx2 = await browser.newContext({ locale: 'de-DE' });
  const other = await ctx2.newPage();
  await login(other);
  await openDb(s.d.id, other);
  await other.getByRole('tab', { name: 'Board' }).click();
  await expect(column(s.todo.id, other).getByTestId('card')).toHaveCount(2);

  // Im zweiten Client (im Vordergrund) ziehen, der erste sieht es live ohne Neuladen
  await dragTo(
    column(s.todo.id, other).getByTestId('card').first(),
    column(s.done.id, other),
    0.5,
    other,
  );
  await expect(column(s.done.id, other).getByTestId('card')).toHaveText(['Einkaufen']);
  await expect(head(s.done.id, other).getByTestId('column-count')).toHaveText('1');
  await expect(head(s.todo.id, other).getByTestId('column-count')).toHaveText('1');
  await expect(column(s.done.id).getByTestId('card')).toHaveText(['Einkaufen']);
  await expect(column(s.todo.id).getByTestId('card')).toHaveText(['Steuer']);
  await expect(head(s.done.id).getByTestId('column-count')).toHaveText('1');

  // Innerhalb einer Spalte umsortieren: Steuer über Urlaub planen in "In Bearbeitung"
  await dragTo(
    column(s.todo.id, other).getByTestId('card').first(),
    column(s.doing.id, other).getByTestId('card').first(),
    0.15,
    other,
  );
  await expect(column(s.doing.id, other).getByTestId('card')).toHaveText([
    'Steuer',
    'Urlaub planen',
  ]);
  await expect(column(s.doing.id).getByTestId('card')).toHaveText(['Steuer', 'Urlaub planen']);

  // Nach dem Neuladen gespeichert
  await page.reload();
  await expect(column(s.doing.id).getByTestId('card')).toHaveText(['Steuer', 'Urlaub planen']);
  await expect(column(s.done.id).getByTestId('card')).toHaveText(['Einkaufen']);
  const row = await api('GET', `/databases/${s.d.id}/rows/${s.rows['Einkaufen']!.id}`);
  expect(row.values[s.status.id]).toBe(s.done.id);
  await ctx2.close();
});

test('Board: Karten-Properties, Spalte ausblenden, Gruppe anlegen, Swimlanes, neue Karte', async () => {
  const s = await setupDb('Board-Einstellungen');
  await openDb(s.d.id);
  await addView('board');
  await expect(page.getByTestId('board')).toBeVisible();

  // Punkte auf den Karten zeigen, Kartengröße ändern
  await page.getByTestId('view-settings').click();
  await page.locator('[data-testid="card-property"][data-property="Punkte"]').click();
  await page.getByTestId('card-size').selectOption('large');
  await page.keyboard.press('Escape');
  await expect(column(s.todo.id).getByTestId('card').first().getByTestId('card-value')).toHaveText(
    '3',
  );

  // Spalte ausblenden und wieder einblenden
  await head(s.done.id).hover();
  await head(s.done.id).getByTestId('column-menu').click();
  await page.getByRole('menuitem', { name: 'Gruppe ausblenden' }).click();
  await expect(head(s.done.id)).toHaveCount(0);
  await expect(page.getByTestId('hidden-groups')).toContainText('Erledigt');
  await page.getByRole('button', { name: 'Erledigt einblenden' }).click();
  await expect(head(s.done.id)).toBeVisible();

  // Neue Gruppe (Option) anlegen
  await page.getByTestId('add-group').click();
  await page.getByTestId('add-group-input').fill('Warten');
  await page.getByTestId('add-group-input').press('Enter');
  await expect(page.getByTestId('board-column-head').filter({ hasText: 'Warten' })).toBeVisible();

  // Neue Karte in einer Spalte bekommt deren Status
  await column(s.doing.id).getByTestId('board-new-card').click();
  await expect(page.getByTestId('row-peek')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(column(s.doing.id).getByTestId('card')).toHaveCount(2);

  // Swimlanes nach Punkte-Bereichen
  await page.getByTestId('view-settings').click();
  await page.getByTestId('sub-group-by').selectOption({ label: 'Punkte' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('swimlane')).not.toHaveCount(0);
  await expect(page.getByTestId('swimlane').filter({ hasText: '0 – 10' })).toBeVisible();
});

test('Board: Spaltenmenü verschiebt alle Seiten der Spalte in den Papierkorb', async () => {
  const s = await setupDb('Board-Papierkorb');
  await openDb(s.d.id);
  await addView('board');
  await expect(head(s.todo.id).getByTestId('column-count')).toHaveText('2');
  // Drei Punkte stehen immer neben dem Namen
  await expect(head(s.todo.id).getByTestId('column-menu')).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await head(s.todo.id).getByTestId('column-menu').click();
  await page.getByRole('menuitem', { name: 'Alle Seiten in den Papierkorb' }).click();
  await expect(column(s.todo.id).getByTestId('card')).toHaveCount(0);
  await expect(head(s.todo.id).getByTestId('column-count')).toHaveText('0');
  // Andere Spalten bleiben, die Seiten liegen im Papierkorb
  await expect(column(s.doing.id).getByTestId('card')).toHaveCount(1);
  const trash = await api<{ id: string }[]>('GET', `/workspaces/${ws}/trash`);
  expect(trash.map((x) => x.id)).toEqual(
    expect.arrayContaining([s.rows['Einkaufen']!.id, s.rows['Steuer']!.id]),
  );
});

test('Liste und Galerie: Layout wechseln, gruppieren, Karte öffnen', async () => {
  const s = await setupDb('Leseliste');
  await openDb(s.d.id);
  await page.getByTestId('view-settings').click();
  await page.locator('[data-testid="layout-option"][data-layout="list"]').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('list-row')).toHaveCount(3);
  await page.getByTestId('view-settings').click();
  await page.getByTestId('group-by').selectOption({ label: 'Status' });
  await page.keyboard.press('Escape');
  await expect(
    page.locator(`[data-testid="view-group"][data-group="${s.todo.id}"] [data-testid="list-row"]`),
  ).toHaveCount(2);

  await page.getByTestId('view-settings').click();
  await page.locator('[data-testid="layout-option"][data-layout="gallery"]').click();
  await page.getByTestId('group-by').selectOption({ label: 'Keine' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('gallery').getByTestId('card')).toHaveCount(3);
  await page.getByTestId('gallery').getByTestId('card').filter({ hasText: 'Steuer' }).click();
  await expect(page.getByTestId('row-peek')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('Feed: Beiträge untereinander mit Eigenschaften, Klick öffnet die Seite', async () => {
  const s = await setupDb('Neuigkeiten');
  await openDb(s.d.id);
  await page.getByTestId('view-settings').click();
  await page.locator('[data-testid="layout-option"][data-layout="feed"]').click();
  await page.keyboard.press('Escape');
  const items = page.getByTestId('feed').getByTestId('feed-item');
  await expect(items).toHaveCount(3);
  // Volle Breite untereinander, nicht als Raster
  const [a, b] = [(await items.nth(0).boundingBox())!, (await items.nth(1).boundingBox())!];
  expect(Math.abs(a.x - b.x)).toBeLessThan(1);
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  await items.filter({ hasText: 'Steuer' }).click();
  await expect(page.getByTestId('row-peek')).toBeVisible();
  await page.keyboard.press('Escape');
  // Als eigene Ansicht anlegbar
  await addView('feed');
  await expect(page.getByTestId('feed').getByTestId('feed-item')).toHaveCount(3);
});

test('Kalender: mehrtägige Einträge, Ziehen auf einen anderen Tag, Klick zum Anlegen', async () => {
  const s = await setupDb('Termine');
  await openDb(s.d.id);
  await addView('calendar');
  await expect(page.getByTestId('calendar')).toBeVisible();
  const event = (title: string) => page.getByTestId('calendar-event').filter({ hasText: title });
  await expect(event('Steuer')).toBeVisible();
  // Urlaub über drei Tage: drei Spalten breit (über eine Wochengrenze in zwei Stücken)
  const dayCell = (day: string) => page.locator(`[data-testid="calendar-day"][data-day="${day}"]`);
  const cellBox = (await dayCell(s.mid).boundingBox())!;
  let width = 0;
  for (const seg of await event('Urlaub planen').all()) width += (await seg.boundingBox())!.width;
  expect(width).toBeGreaterThan(cellBox.width * 2.5);
  expect(width).toBeLessThan(cellBox.width * 3.1);

  // Steuer vom 14. auf den 20. ziehen
  const target = `${s.mid.slice(0, 8)}20`;
  await dayCell(target).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await dragTo(event('Steuer'), dayCell(target));
  await expect
    .poll(
      async () =>
        (await api('GET', `/databases/${s.d.id}/rows/${s.rows['Steuer']!.id}`)).values[s.date.id]
          ?.start,
    )
    .toBe(target);
  await page.reload();
  const steuer = (await event('Steuer').boundingBox())!;
  const t20 = (await dayCell(target).boundingBox())!;
  expect(steuer.x).toBeGreaterThanOrEqual(t20.x - 1);
  expect(steuer.x).toBeLessThan(t20.x + t20.width);

  // Neuer Eintrag per Klick auf einen Tag
  const day = `${s.mid.slice(0, 8)}10`;
  await dayCell(day).hover();
  await dayCell(day).getByTestId('calendar-new').click();
  await expect(page.getByTestId('row-peek')).toBeVisible();
  await page.keyboard.press('Escape');
  // Steuer, neuer Eintrag und Urlaub (über die Wochengrenze zwei Stücke)
  await expect(page.getByTestId('calendar-event').filter({ hasText: 'Ohne Titel' })).toHaveCount(1);

  // Wochenansicht
  await page.getByTestId('calendar-week').click();
  await expect(page.getByTestId('calendar-day')).toHaveCount(7);
});

test('Notion-Bedienung: Eigenschaften im Kalender, Optionen bearbeiten, Datum wählen, Auswahlliste', async () => {
  const s = await setupDb('Schule');
  const fach = await api('POST', `/databases/${s.d.id}/properties`, {
    name: 'Art',
    type: 'select',
    config: {
      options: [
        { id: crypto.randomUUID(), name: 'Arbeit', color: 'red' },
        { id: crypto.randomUUID(), name: 'Test', color: 'green' },
      ],
    },
  });
  const arbeit = fach.config.options[0].id as string;
  await api('PATCH', `/databases/${s.d.id}/rows/${s.rows['Steuer']!.id}/properties`, {
    values: { [fach.id]: arbeit },
  });
  await openDb(s.d.id);
  const cellOf = (row: string, prop: string) =>
    page
      .getByTestId('table-row')
      .filter({ hasText: row })
      .locator(`[data-testid="cell"][data-property="${prop}"]`);

  // Option umbenennen und umfärben über die drei Punkte
  await cellOf('Steuer', 'Art').click();
  const opt = page.getByTestId('option').filter({ hasText: 'Arbeit' });
  await opt.hover();
  await opt.locator('xpath=..').getByTestId('option-menu').click();
  await expect(page.getByTestId('option-menu-content')).toBeVisible();
  await page.getByTestId('option-name').fill('Klausur');
  await page.locator('[data-testid="option-color"][data-color="blue"]').click();
  await page.getByTestId('option-name').press('Enter');
  await expect
    .poll(async () => {
      const db = await api('GET', `/databases/${s.d.id}`);
      const o = db.properties.find((x: { id: string }) => x.id === fach.id).config.options[0];
      return `${o.name}/${o.color}`;
    })
    .toBe('Klausur/blue');
  await page.keyboard.press('Escape');
  await expect(cellOf('Steuer', 'Art')).toContainText('Klausur');

  // Eigene Farbe über den Farbwähler
  await cellOf('Steuer', 'Art').click();
  const klausur = page.getByTestId('option').filter({ hasText: 'Klausur' });
  await klausur.hover();
  await klausur.locator('xpath=..').getByTestId('option-menu').click();
  await page.getByTestId('option-custom-color').click();
  await expect(page.getByTestId('color-picker')).toBeVisible();
  await page.getByTestId('color-hex').fill('#12a4b6');
  await page.getByTestId('color-hex').press('Enter');
  await expect
    .poll(async () => {
      const db = await api('GET', `/databases/${s.d.id}`);
      return db.properties.find((x: { id: string }) => x.id === fach.id).config.options[0].color;
    })
    .toBe('#12a4b6');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Option löschen
  await cellOf('Einkaufen', 'Art').click();
  const test = page.getByTestId('option').filter({ hasText: 'Test' });
  await test.hover();
  await test.locator('xpath=..').getByTestId('option-menu').click();
  await page.getByTestId('option-delete').click();
  await expect(page.getByTestId('option').filter({ hasText: 'Test' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Datum über den eigenen Kalender wählen und tippen
  await cellOf('Einkaufen', 'Fällig').click();
  await expect(page.getByTestId('date-editor')).toBeVisible();
  const day = `${dayIn(0).slice(0, 7)}-10`;
  await page.locator(`[data-testid="calendar-picker"] [data-day="${day}"]`).first().click();
  const fall = async () =>
    (await api('GET', `/databases/${s.d.id}/rows/${s.rows['Einkaufen']!.id}`)).values[s.date.id]
      ?.start;
  await expect.poll(fall).toBe(day);
  await page.getByTestId('date-start').fill('3.2.2027');
  await page.getByTestId('date-start').press('Enter');
  await expect.poll(fall).toBe('2027-02-03');

  // Datumsformat und Erinnerung über die Untermenüs wie in Notion
  await page.getByTestId('date-format').click();
  await page.locator('[data-testid="date-format-option"][data-value="year_month_day"]').click();
  await expect
    .poll(async () => {
      const db = await api('GET', `/databases/${s.d.id}`);
      return db.properties.find((x: { id: string }) => x.id === s.date.id).config.dateFormat;
    })
    .toBe('year_month_day');
  await expect(page.getByTestId('date-format')).toContainText('Jahr/Monat/Tag');
  await page.getByTestId('date-reminder').click();
  await expect(page.getByTestId('date-reminder-menu')).toContainText('1 Woche vorher (09:00)');
  await page.locator('[data-testid="date-reminder-option"][data-value="1d"]').click();
  await expect(page.getByTestId('date-reminder')).toContainText('1 Tag vorher');
  const reminder = await api(
    'GET',
    `/databases/${s.d.id}/rows/${s.rows['Einkaufen']!.id}/reminders/${s.date.id}`,
  );
  expect(reminder.offset).toBe('1d');
  await page.keyboard.press('Escape');
  await expect(cellOf('Einkaufen', 'Fällig')).toContainText('2027/02/03');

  // Eigene Auswahlliste statt Browser-Menü (Layout der Zeitleiste)
  await addView('timeline');
  await page.getByTestId('timeline-zoom').click();
  await expect(page.getByTestId('select-list')).toBeVisible();
  await page.getByTestId('select-list').getByRole('option', { name: 'Tag' }).click();
  await expect(page.getByTestId('timeline-zoom')).toHaveValue('day');

  // Kalender zeigt die gewählten Eigenschaften auf den Einträgen
  await addView('calendar');
  await page.getByTestId('view-settings').click();
  await page.locator('[data-testid="card-property"][data-property="Art"]').click();
  await page.keyboard.press('Escape');
  // Wochenenden sind hinterlegt
  await expect(page.locator('[data-testid="calendar-day"][data-weekend]')).not.toHaveCount(0);
  const steuer = page.getByTestId('calendar-event').filter({ hasText: 'Steuer' });
  await expect(steuer.getByTestId('calendar-event-prop')).toContainText('Klausur');

  // Seiten in Datenbanken haben in der Vorschau dasselbe Drei-Punkte-Menü
  await steuer.click();
  await expect(page.getByTestId('row-peek')).toBeVisible();
  await page.getByTestId('peek-menu').click();
  await page.getByTestId('peek-trash').click();
  await expect(page.getByTestId('row-peek')).toHaveCount(0);
  await expect(page.getByTestId('calendar-event').filter({ hasText: 'Steuer' })).toHaveCount(0);

  // Kürzlich verwendet: dasselbe Drei-Punkte-Menü wie im Seitenbaum
  const recent = page.getByTestId('section-recent').getByTestId('section-item').first();
  await recent.hover();
  await recent.getByRole('button', { name: 'Weitere Aktionen' }).click();
  await expect(page.getByRole('menuitem', { name: 'Link kopieren' })).toBeVisible();
  await page.keyboard.press('Escape');
});

test('Zeitleiste: Balken verschieben und Ende ziehen, Heute-Linie', async () => {
  const s = await setupDb('Projektplan');
  await openDb(s.d.id);
  await addView('timeline');
  await expect(page.getByTestId('timeline')).toBeVisible();
  await page.getByTestId('timeline-zoom').selectOption('day');
  await expect(page.getByTestId('timeline-today-line')).toBeVisible();
  const bar = page.locator('[data-testid="timeline-bar"]').filter({ hasText: 'Urlaub planen' });
  await bar.scrollIntoViewIfNeeded();
  const box = (await bar.boundingBox())!;
  expect(box.width).toBeGreaterThan(200); // 3 Tage à 80 px

  // Zwei Tage nach rechts verschieben
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  const shifted = (d: string, n: number) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  await expect
    .poll(
      async () =>
        (await api('GET', `/databases/${s.d.id}/rows/${s.rows['Urlaub planen']!.id}`)).values[
          s.date.id
        ],
    )
    .toMatchObject({ start: shifted(s.mid, 2), end: shifted(s.mid, 4) });

  // Ende einen Tag weiter ziehen
  const b2 = (await bar.boundingBox())!;
  const handle = bar.getByTestId('timeline-resize-end');
  // Je nach heutigem Datum liegt das Ende rechts außerhalb des sichtbaren Bereichs
  await handle.scrollIntoViewIfNeeded();
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 80, h.y + h.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        (await api('GET', `/databases/${s.d.id}/rows/${s.rows['Urlaub planen']!.id}`)).values[
          s.date.id
        ],
    )
    .toMatchObject({ start: shifted(s.mid, 2), end: shifted(s.mid, 5) });
  expect(b2.width).toBeGreaterThan(200);
});

test('Gesperrte Datenbank: Ansichten fest, Einträge bearbeitbar', async () => {
  const s = await setupDb('Gesperrt');
  await openDb(s.d.id);
  await page.getByTestId('view-settings').click();
  await page.getByTestId('lock-database').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('database-locked')).toBeVisible();
  await expect(page.getByTestId('add-view')).toHaveCount(0);
  await page.getByTestId('view-settings').click();
  await expect(page.locator('[data-testid="layout-option"][data-layout="board"]')).toBeDisabled();
  await page.keyboard.press('Escape');
  // Zeilen bleiben bearbeitbar
  await expect(page.getByTestId('new-row')).toBeVisible();
});

test('Ansichten: Überlauf mit Suche, Filter-Chips und Ansichtsoptionen', async () => {
  const s = await setupDb('Viele Ansichten');
  const first = s.d.views[0].id as string;
  for (let i = 1; i <= 8; i++)
    await api('POST', `/databases/${s.d.id}/views`, { name: `Planung Nummer ${i}`, type: 'table' });
  await openDb(s.d.id);

  // Nicht alle Reiter passen: "N weitere …" öffnet die durchsuchbare Liste
  const more = page.getByTestId('more-views');
  await expect(more).toBeVisible();
  await more.click();
  await expect(page.getByTestId('all-views-row')).toHaveCount(9);
  await page.getByTestId('views-search').fill('Nummer 8');
  await expect(page.getByTestId('all-views-row')).toHaveCount(1);
  await page.getByTestId('all-views-row').getByRole('button', { name: 'Planung Nummer 8' }).click();
  // Die gewählte Ansicht ist sichtbar und aktiv, auch wenn sie sonst im Überlauf läge
  await expect(page.getByRole('tab', { name: 'Planung Nummer 8' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Filter- und Sortier-Chips: zurück zur ersten Ansicht, Filter per API setzen
  await page.getByRole('tab', { name: 'Tabelle' }).click();
  await expect(page.getByRole('tab', { name: 'Tabelle' })).toHaveAttribute('aria-selected', 'true');
  await api('PATCH', `/databases/${s.d.id}/views/${first}`, {
    config: {
      filter: {
        type: 'group',
        op: 'and',
        children: [
          { type: 'condition', propertyId: s.status.id, operator: 'is', value: s.todo.id },
        ],
      },
      sorts: [{ propertyId: s.points.id, direction: 'desc' }],
    },
  });
  await page.reload();
  const chips = page.getByTestId('filter-chips');
  await expect(chips.getByTestId('filter-chip')).toHaveText(`Status: ${s.todo.name}`);
  await expect(chips.getByTestId('sort-chip')).toHaveText('Punkte');
  await expect(page.getByTestId('open-row')).toHaveCount(2);
  // Klick auf den Chip öffnet nur diese Regel, "Filter löschen" entfernt sie
  await chips.getByTestId('filter-chip').click();
  await expect(page.getByTestId('single-filter')).toBeVisible();
  await page.getByTestId('remove-single-filter').click();
  await expect(chips.getByTestId('filter-chip')).toHaveCount(0);
  await expect(page.getByTestId('open-row')).toHaveCount(3);
  // "+ Filter" legt über die Eigenschaft eine neue Regel an
  await chips.getByTestId('chips-add-filter').click();
  await page.getByTestId('chips-filter-property').filter({ hasText: 'Punkte' }).click();
  await expect(chips.getByTestId('filter-chip')).toContainText('Punkte');
  // Filter-Icon klappt die Leiste nur ein und aus, der Filter bleibt aktiv
  const filterButton = page.getByTestId('filter-button');
  await filterButton.click();
  await expect(page.getByTestId('filter-chips')).toHaveCount(0);
  await expect(filterButton).toHaveAttribute('data-chips', 'hidden');
  await expect(filterButton).toContainText('1');
  await expect(page.getByTestId('filter-editor')).toHaveCount(0);
  await filterButton.click();
  await expect(chips.getByTestId('filter-chip')).toContainText('Punkte');
  // Der volle Editor (Gruppen) ist über "+ Filter" erreichbar
  await chips.getByTestId('chips-add-filter').click();
  await page.getByTestId('chips-advanced-filter').click();
  await expect(page.getByTestId('filter-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  // Sortierung löschen lässt die Chip-Zeile verschwinden, sobald auch der Filter weg ist
  await chips.getByTestId('sort-chip').click();
  await page.getByTestId('clear-sorts').click();
  await page.keyboard.press('Escape');
  await chips.getByTestId('filter-chip').click();
  await page.getByTestId('remove-single-filter').click();
  await expect(page.getByTestId('filter-chips')).toHaveCount(0);

  // Ansichtsoptionen: senkrechte Linien aus, Einträge im Mittelfenster öffnen
  await page.getByTestId('view-settings').click();
  await page.getByTestId('opt-vertical-lines').click();
  await expect(page.getByTestId('opt-vertical-lines')).not.toBeChecked();
  await page.getByTestId('opt-open-in').selectOption('center');
  await page.keyboard.press('Escape');
  const cell = page.getByRole('gridcell').first();
  await expect(cell).toHaveCSS('border-right-width', '0px');
  await page.getByTestId('open-row').first().click();
  await expect(page.getByTestId('row-peek')).toHaveAttribute('data-variant', 'center');
  await page.keyboard.press('Escape');
  // Ganze Seite: navigiert zur Zeile
  await page.getByTestId('view-settings').click();
  await page.getByTestId('opt-open-in').selectOption('full');
  await page.keyboard.press('Escape');
  await page.getByTestId('open-row').first().click();
  await expect(page).toHaveURL(new RegExp(`/p/(?!${s.d.id})`));
});

test('Performance: Board mit 2.000 Karten und 10 Spalten', async () => {
  test.setTimeout(180_000);
  const d = await api('POST', `/workspaces/${ws}/databases`, {
    scope: 'TEAM',
    title: 'Großes Board',
  });
  const options = Array.from({ length: 10 }, (_, i) => ({
    id: crypto.randomUUID(),
    name: `Spalte ${i + 1}`,
    color: 'blue',
  }));
  const sel = await api('POST', `/databases/${d.id}/properties`, {
    name: 'Phase',
    type: 'select',
    config: { options },
  });
  // 2.000 Zeilen in parallelen Blöcken anlegen
  await page.evaluate(
    async ({ dbId, propId, ids }) => {
      const make = (i: number) =>
        fetch(`/api/databases/${dbId}/rows`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: `Karte ${i}`, values: { [propId]: ids[i % ids.length] } }),
        });
      for (let i = 0; i < 2000; i += 50)
        await Promise.all(Array.from({ length: 50 }, (_, k) => make(i + k)));
    },
    { dbId: d.id, propId: sel.id, ids: options.map((o) => o.id) },
  );
  const view = await api('POST', `/databases/${d.id}/views`, { name: 'Board', type: 'board' });
  expect(view.config.groupBy.propertyId).toBe(sel.id);

  await page.goto(`/w/${ws}/p/${d.id}`);
  await expect(page.getByTestId('database-view')).toBeVisible();
  const t0 = Date.now();
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(head(options[9]!.id).getByTestId('column-count')).toHaveText('200');
  await expect(column(options[9]!.id).getByTestId('card')).toHaveCount(100);
  const openMs = Date.now() - t0;
  console.log(`Board mit 2.000 Karten geöffnet in ${openMs} ms`);
  expect(openMs).toBeLessThan(5000);

  // Ziehen bleibt flüssig: Karte in eine andere Spalte, Zähler stimmen danach
  await page.bringToFront();
  const t1 = Date.now();
  await dragTo(column(options[0]!.id).getByTestId('card').first(), head(options[1]!.id));
  await expect(head(options[1]!.id).getByTestId('column-count')).toHaveText('201');
  await expect(head(options[0]!.id).getByTestId('column-count')).toHaveText('199');
  console.log(`Ziehen bis zum aktualisierten Zähler: ${Date.now() - t1} ms`);

  // Nachladen beim Scrollen ans Ende einer Spalte
  await column(options[9]!.id).getByTestId('card').last().scrollIntoViewIfNeeded();
  // Großzügige Frist: Nach dem Ziehen laden alle Spalten neu, auf langsamen Runnern dauert das
  await expect(column(options[9]!.id).getByTestId('card')).toHaveCount(200, { timeout: 15_000 });
});

test('Zeilenseite: Sichtbarkeit, weitere Eigenschaften, neue Eigenschaft und Leer-Hinweis', async () => {
  const { rows } = await setupDb('Zeilenseite');
  await page.goto(`/w/${ws}/p/${rows['Einkaufen']!.id}`);
  const props = page.getByTestId('row-properties');
  const due = props.locator('[data-row-property="Fällig"]');
  await expect(due).toBeVisible();
  // Leere Zeile: Hinweis auf Enter und Vorlage
  await expect(page.getByTestId('empty-hint')).toContainText('Drücke Enter');
  // "Fällig" ist leer: bei leerem Wert ausblenden
  await due.getByTestId('row-property-label').click();
  await page.getByTestId('visibility-hide_empty').click();
  await expect(due).toHaveCount(0);
  const more = page.getByTestId('more-properties');
  await expect(more).toHaveText('1 weitere Eigenschaft');
  await more.click();
  await expect(due).toBeVisible();
  await expect(more).toHaveText('1 Eigenschaft ausblenden');
  // Neue Eigenschaft direkt auf der Seite
  await page.getByTestId('row-add-property').click();
  await page.getByTestId('type-text').click();
  await expect(props.locator('[data-row-property="Text"]')).toBeVisible();
  // Gilt für alle Zeilen und bleibt nach dem Neuladen
  await page.goto(`/w/${ws}/p/${rows['Steuer']!.id}`);
  await expect(
    page.getByTestId('row-properties').locator('[data-row-property="Fällig"]'),
  ).toBeVisible();
  await page.goto(`/w/${ws}/p/${rows['Einkaufen']!.id}`);
  await expect(page.getByTestId('more-properties')).toHaveText('1 weitere Eigenschaft');
  // Sobald der Inhalt nicht mehr leer ist, verschwindet der Hinweis
  await page.getByTestId('editor').click();
  await page.keyboard.type('Milch');
  await expect(page.getByTestId('empty-hint')).toHaveCount(0);
});

test('Zeitleiste: Abhängigkeiten einrichten und per Ziehen verknüpfen', async () => {
  const { d } = await setupDb('Abhängigkeiten');
  await openDb(d.id);
  await addView('timeline');
  await expect(page.getByTestId('timeline')).toBeVisible();
  await page.getByTestId('timeline-zoom').selectOption('day');
  // Heute: rote Linie mit dem Datum im Kreis
  await expect(page.getByTestId('timeline-today-marker')).toHaveText(
    String(berlinToday().getDate()),
  );
  await page.getByTestId('timeline-setup-deps').click();
  await expect(page.getByTestId('timeline-setup-deps')).toHaveCount(0);
  const tax = page.locator('[data-testid="timeline-bar"]').filter({ hasText: 'Steuer' });
  const trip = page.locator('[data-testid="timeline-bar"]').filter({ hasText: 'Urlaub planen' });
  const rowId = await tax.getAttribute('data-row');
  const connect = page.locator(`[data-testid="timeline-connect"][data-row="${rowId}"]`);
  await tax.hover();
  const from = (await connect.boundingBox())!;
  const to = (await trip.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  // "Urlaub planen" beginnt am selben Tag, an dem "Steuer" endet: Pfeil rot (zu früh)
  const arrow = page.getByTestId('timeline-arrow');
  await expect(arrow).toHaveCount(1);
  await expect(arrow).toHaveAttribute('data-late', 'true');
  // Gespeichert als Relation "Blockiert durch" (und Gegenseite "Blockiert")
  const db = await api('GET', `/databases/${d.id}`);
  expect(db.properties.map((p: { name: string }) => p.name)).toEqual(
    expect.arrayContaining(['Blockiert durch', 'Blockiert']),
  );
  await page.reload();
  await expect(page.getByTestId('timeline-arrow')).toHaveCount(1);
});

test('Unterelemente: einschalten, Unterelement anlegen, einklappen', async () => {
  const s = await setupDb('Unterelemente');
  await openDb(s.d.id);
  await page.getByTestId('view-settings').click();
  await page.getByTestId('opt-sub-items').click();
  await expect(page.getByTestId('opt-sub-items')).toBeChecked();
  await page.keyboard.press('Escape');
  // Die Selbst-Relation mit Gegenseite wird automatisch angelegt
  await expect
    .poll(async () =>
      (await api('GET', `/databases/${s.d.id}`)).properties.map((p: { name: string }) => p.name),
    )
    .toEqual(expect.arrayContaining(['Übergeordnetes Element', 'Unterelemente']));
  const parentRow = page.locator(`[role="row"][data-row-id="${s.rows['Einkaufen']!.id}"]`);
  const toggle = parentRow.getByTestId('sub-items-toggle');
  await expect(toggle).toHaveAttribute('data-count', '0');
  await parentRow.hover();
  await toggle.click();
  await page.getByTestId('add-sub-item').click();
  await expect(toggle).toHaveAttribute('data-count', '1');
  await expect(page.locator('[role="row"][data-depth="1"]')).toHaveCount(1);
  // Ein bestehender Eintrag wird über die Relation zum Unterelement
  const parentProp = (await api('GET', `/databases/${s.d.id}`)).properties.find(
    (p: { name: string }) => p.name === 'Übergeordnetes Element',
  );
  await api('PATCH', `/databases/${s.d.id}/rows/${s.rows['Steuer']!.id}/properties`, {
    values: { [parentProp.id]: [s.rows['Einkaufen']!.id] },
  });
  await page.reload();
  await expect(toggle).toHaveAttribute('data-count', '2');
  // Eingeklappt nach dem Neuladen: nur die Wurzeln sind sichtbar
  await expect(page.locator('[role="row"][data-depth="1"]')).toHaveCount(0);
  await toggle.click();
  await expect(page.locator('[role="row"][data-depth="1"]')).toHaveCount(2);
  await toggle.click();
  await expect(page.locator('[role="row"][data-depth="1"]')).toHaveCount(0);
  // Ausschalten zeigt wieder alle Einträge flach
  await page.getByTestId('view-settings').click();
  await page.getByTestId('opt-sub-items').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sub-items-toggle')).toHaveCount(0);
  await expect(page.locator('[role="row"][data-depth="0"]')).toHaveCount(4);
});

test('Zahlen als Balken und Ring anzeigen', async () => {
  const s = await setupDb('Fortschritt');
  await openDb(s.d.id);
  await page.locator('[data-testid="column-header"][data-property="Punkte"]').click();
  await page.getByTestId('number-display').selectOption('bar');
  await expect(page.getByTestId('number-bar')).toHaveCount(3);
  // Teilen durch 10: 8 Punkte füllen den Balken zu 80 Prozent
  await page.getByTestId('number-divide-by').fill('10');
  await page.getByTestId('number-divide-by').press('Enter');
  const row = (title: string) => page.locator(`[role="row"][data-row-id="${s.rows[title]!.id}"]`);
  await expect(row('Urlaub planen').getByTestId('number-bar')).toHaveAttribute('data-ratio', '0.8');
  await page.getByTestId('number-show-number').click();
  await expect(page.getByTestId('number-show-number')).not.toBeChecked();
  await expect(row('Urlaub planen').getByTestId('number-bar')).not.toContainText('8');
  await page.getByTestId('number-display').selectOption('ring');
  await page.keyboard.press('Escape');
  await expect(row('Steuer').getByTestId('number-ring')).toHaveAttribute('data-ratio', '0.5');
  const cfg = (await api('GET', `/databases/${s.d.id}`)).properties.find(
    (p: { id: string }) => p.id === s.points.id,
  ).config;
  expect(cfg).toMatchObject({ display: 'ring', divideBy: 10, showNumber: false });
});

test('Tabelle gruppieren: Abschnitte, Einklappen, neue Zeile in der Gruppe', async () => {
  const s = await setupDb('Gruppierte Tabelle');
  await openDb(s.d.id);
  await page.getByTestId('view-settings').click();
  await page.getByTestId('group-by').selectOption({ label: 'Status' });
  await page.keyboard.press('Escape');
  const group = (key: string) => page.locator(`[data-testid="view-group"][data-group="${key}"]`);
  await expect(group(s.todo.id).getByTestId('table-row')).toHaveCount(2);
  await expect(group(s.doing.id).getByTestId('table-row')).toHaveCount(1);
  await expect(group(s.todo.id).getByTestId('group-count')).toHaveText('2');
  // Neue Zeile in einer Gruppe bekommt deren Status
  await group(s.doing.id).getByTestId('add-row').click();
  await expect(group(s.doing.id).getByTestId('table-row')).toHaveCount(2);
  await expect(group(s.doing.id).getByTestId('group-count')).toHaveText('2');
  // Einklappen bleibt nach dem Neuladen erhalten
  await group(s.todo.id).getByTestId('group-toggle').click();
  await expect(group(s.todo.id).getByTestId('table-row')).toHaveCount(0);
  await page.reload();
  await expect(group(s.todo.id).getByTestId('group-toggle')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(group(s.doing.id).getByTestId('table-row')).toHaveCount(2);
  // Ohne Gruppierung wieder eine einzige Tabelle
  await page.getByTestId('view-settings').click();
  await page.getByTestId('group-by').selectOption({ label: 'Keine' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('table-groups')).toHaveCount(0);
  await expect(page.getByTestId('table-row')).toHaveCount(4);
});

test('Tabelle per Tastatur: Pfeiltasten, Tippen zum Bearbeiten, Entf leert', async () => {
  const s = await setupDb('Tastatur');
  await openDb(s.d.id);
  const row = (title: string) => page.locator(`[role="row"][data-row-id="${s.rows[title]!.id}"]`);
  const focusedProperty = () =>
    page.evaluate(() => document.activeElement?.getAttribute('data-property') ?? null);
  // Klick bearbeitet, Escape kehrt zur ausgewählten Zelle zurück
  await row('Einkaufen').locator('[data-testid="cell"][data-property="Name"]').click();
  await page.keyboard.press('Escape');
  await expect.poll(focusedProperty).toBe('Name');
  await page.keyboard.press('ArrowDown');
  // Tippen ersetzt den Inhalt, Enter speichert und bleibt auf der Zelle
  await page.keyboard.type('Steuern 2026');
  await page.keyboard.press('Enter');
  await expect(row('Steuer').locator('[data-property="Name"]').first()).toContainText(
    'Steuern 2026',
  );
  await expect.poll(focusedProperty).toBe('Name');
  // Nach rechts bis zur Zahl, Entf leert, Tippen setzt neu
  for (let i = 0; i < 8 && (await focusedProperty()) !== 'Punkte'; i++)
    await page.keyboard.press('ArrowRight');
  await expect.poll(focusedProperty).toBe('Punkte');
  await page.keyboard.press('Delete');
  await expect
    .poll(
      async () =>
        (await api('GET', `/databases/${s.d.id}/rows/${s.rows['Steuer']!.id}`)).values[
          s.points.id
        ] ?? null,
    )
    .toBeNull();
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect
    .poll(
      async () =>
        (await api('GET', `/databases/${s.d.id}/rows/${s.rows['Steuer']!.id}`)).values[s.points.id],
    )
    .toBe(7);
  await page.keyboard.press('ArrowUp');
  await expect.poll(focusedProperty).toBe('Punkte');
  await expect(page.locator(':focus')).toContainText('3');
});

test('Tabelle: Zellen mit Strg+C und Strg+V kopieren und einfügen', async () => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const s = await setupDb('Zwischenablage');
  await openDb(s.d.id);
  const row = (title: string) => page.locator(`[role="row"][data-row-id="${s.rows[title]!.id}"]`);
  const value = async (title: string, propId: string) =>
    (await api('GET', `/databases/${s.d.id}/rows/${s.rows[title]!.id}`)).values[propId] ?? null;
  // Status von "Urlaub planen" (In Bearbeitung) nach "Steuer" kopieren
  await row('Urlaub planen').locator('[data-testid="cell"][data-property="Name"]').click();
  await page.keyboard.press('Escape');
  for (let i = 0; i < 6; i++) {
    const p = await page.evaluate(() => document.activeElement?.getAttribute('data-property'));
    if (p === 'Status') break;
    await page.keyboard.press('ArrowRight');
  }
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => value('Steuer', s.status.id)).toBe(s.doing.id);
  // Unpassender Text (kein Status mit diesem Namen) ändert nichts und meldet sich
  await page.evaluate(() => navigator.clipboard.writeText('Gibt es nicht'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByText('Der eingefügte Text passt nicht zu „Status“')).toBeVisible();
  expect(await value('Steuer', s.status.id)).toBe(s.doing.id);
});
