import { expect, test, type Locator, type Page } from '@playwright/test';

/** Planen: Kalender und Aufgaben über alle Datenbanken */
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
type Id = { id: string };
async function database(title: string, columns: [string, string][]) {
  const db = await post<Id>(`/workspaces/${ws}/databases`, { scope: 'PRIVATE', title });
  const props: Record<string, string> = {};
  for (const [name, type] of columns)
    props[name] = (await post<Id>(`/databases/${db.id}/properties`, { name, type })).id;
  const add = (name: string, values: Record<string, unknown> = {}) =>
    post<Id>(`/databases/${db.id}/rows`, {
      title: name,
      values: Object.fromEntries(Object.entries(values).map(([k, v]) => [props[k]!, v])),
    });
  return { id: db.id, add };
}
async function drag(from: Locator, to: { x: number; y: number }, grab?: { x: number; y: number }) {
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + (grab?.x ?? box.width / 2), box.y + (grab?.y ?? box.height / 2));
  await page.mouse.down();
  await page.mouse.move(to.x, to.y - 12, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

test('Kalender: anlegen, ziehen, Dauer ändern, ansehen, ausblenden, löschen', async () => {
  const name = `Termine ${RUN}`;
  const db = await database(name, [['Termin', 'date']]);
  await db.add(`Reise ${RUN}`, { Termin: { start: day(0), end: day(2) } });
  await page.goto(`/w/${ws}/tools/calendar`);
  const entry = (title: string) =>
    page.locator(`[data-testid="cal-entry"][data-title="${title} ${RUN}"]`);
  const column = (d: string) => page.locator(`[data-cal-time="${d}"]`);
  /** Stelle in einer Spalte, zur Uhrzeit gerollt */
  const at = async (d: string, hour: number) => {
    const box = (await column(d).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + (box.height / 24) * hour };
  };
  await page.getByTestId('cal-view-day').click();
  await expect(page.getByTestId('cal-stage')).toHaveAttribute('data-view', 'day');
  await expect(entry('Reise')).toBeVisible();
  await expect(page.getByTestId('cal-now')).toBeVisible();
  const scroll = (hour: number) =>
    page.getByTestId('cal-time-grid').evaluate((el, h) => (el.scrollTop = h * 52), hour);

  // Klick in freie Zeit: Entwurf mit Fenster daneben
  await scroll(7);
  const ten = await at(day(0), 10);
  await page.mouse.click(ten.x, ten.y + 3);
  await page.getByTestId('cal-title').fill(`Zahnarzt ${RUN}`);
  await page.getByTestId('cal-target').selectOption({ label: name });
  await page.getByTestId('cal-save').click();
  await expect(page.getByTestId('cal-popup')).toHaveCount(0);
  await expect(entry('Zahnarzt')).toHaveAttribute('data-start', '10:00');
  await expect(entry('Zahnarzt')).toHaveAttribute('data-end', '11:00');

  // Verschieben, dann die untere Kante ziehen
  await drag(entry('Zahnarzt'), await at(day(0), 13), { x: 60, y: 1 });
  await expect(entry('Zahnarzt')).toHaveAttribute('data-start', '13:00');
  await drag(page.getByTestId('cal-resize').last(), await at(day(0), 15.5));
  await expect(entry('Zahnarzt')).toHaveAttribute('data-end', '15:30');
  await page.reload();
  await scroll(7);
  await expect(entry('Zahnarzt')).toHaveAttribute('data-start', '13:00');
  await expect(entry('Zahnarzt')).toHaveAttribute('data-end', '15:30');

  // Im Fenster ändern
  await entry('Zahnarzt').click();
  await expect(page.getByTestId('cal-source')).toHaveText(name);
  await page.getByTestId('cal-title').fill(`Kontrolle ${RUN}`);
  await page.getByTestId('cal-from').fill('14:00');
  await expect(page.getByTestId('cal-to')).toHaveValue('16:30');
  await page.getByTestId('cal-save').click();
  await expect(entry('Kontrolle')).toHaveAttribute('data-start', '14:00');

  // Tasten: Monat, Liste, blättern, heute
  await page.keyboard.press('m');
  await expect(page.getByTestId('cal-month-grid')).toBeVisible();
  await expect(entry('Reise').first()).toBeVisible();
  const heading = page.getByTestId('cal-heading');
  await page.keyboard.press('ArrowRight');
  await expect(heading).not.toHaveAttribute('data-day', day(0));
  await page.keyboard.press('h');
  await expect(heading).toHaveAttribute('data-day', day(0));
  await page.keyboard.press('l');
  await expect(
    page.locator(`[data-testid="cal-list-day"][data-day="${day(1)}"]`).locator(entry('Reise')),
  ).toBeVisible();

  // Kalender ausblenden; das bleibt nach dem Neuladen
  const source = page.locator(`[data-testid="cal-source-toggle"][data-title="${name}"]`);
  await source.click();
  await expect(entry('Reise')).toHaveCount(0);
  await page.reload();
  await expect(source).toHaveAttribute('aria-checked', 'false');
  await source.click();

  // Löschen und zurückholen
  await entry('Kontrolle').click();
  await page.getByTestId('cal-delete').click();
  await expect(entry('Kontrolle')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(entry('Kontrolle')).toBeVisible();
});

test('Kalender auf dem Handy: antippen, wischen, Kalenderliste', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    storageState: await page.context().storageState({}),
  });
  const phone = await context.newPage();
  await phone.goto(`/w/${ws}/tools/calendar`);
  await phone.getByTestId('cal-view-day').tap();
  const strip = phone.getByTestId('cal-strip');
  await expect(strip.locator('button')).toHaveCount(7);
  const heading = phone.getByTestId('cal-heading');
  await expect(heading).toHaveAttribute('data-day', day(0));
  const swipe = (from: number, to: number) =>
    phone.getByTestId('cal-stage').evaluate(
      (el, [a, b]) => {
        const fire = (type: string, x: number) => {
          const touch = new Touch({ identifier: 1, target: el, clientX: x, clientY: 500 });
          const list = type === 'touchend' ? [] : [touch];
          el.dispatchEvent(
            new TouchEvent(type, { bubbles: true, touches: list, changedTouches: [touch] }),
          );
        };
        fire('touchstart', a!);
        fire('touchend', b!);
      },
      [from, to],
    );
  await swipe(300, 80);
  await expect(heading).toHaveAttribute('data-day', day(1));
  await swipe(80, 300);
  await expect(heading).toHaveAttribute('data-day', day(0));

  await phone.getByTestId('cal-time-grid').evaluate((el) => (el.scrollTop = 6 * 52));
  const box = (await phone.locator(`[data-cal-time="${day(0)}"]`).boundingBox())!;
  await phone.touchscreen.tap(box.x + 100, box.y + (box.height / 24) * 8 + 4);
  await expect(phone.getByTestId('cal-from')).toHaveValue('08:00');
  await phone.getByTestId('cal-title').fill(`Laufen ${RUN}`);
  await phone.getByTestId('cal-save').tap();
  await expect(
    phone.locator(`[data-testid="cal-entry"][data-title="Laufen ${RUN}"]`),
  ).toHaveAttribute('data-start', '08:00');
  await phone.getByTestId('cal-sources').tap();
  await expect(
    phone.getByTestId('cal-sheet').getByTestId('cal-source-toggle').first(),
  ).toBeVisible();
  await context.close();
});

test('Aufgaben: erfassen, abhaken, verschieben, auswählen und Tastatur', async () => {
  const name = `Projekt ${RUN}`;
  const db = await database(name, [
    ['Fällig', 'date'],
    ['Status', 'status'],
  ]);
  await db.add(`Idee ${RUN}`);
  await db.add(`Skizze ${RUN}`);
  await db.add(`Bericht ${RUN}`, { Fällig: { start: day(-2) } });
  await db.add(`Vortrag ${RUN}`, { Fällig: { start: day(0) } });
  await page.goto(`/w/${ws}/tools/tasks`);
  const row = (title: string) =>
    page.locator(`[data-testid="task-row"][data-title="${title} ${RUN}"]`);
  const heading = page.getByTestId('tasks-heading');
  const list = (id: string) => page.getByTestId(`tasks-list-${id}`);
  await expect(heading).toHaveAttribute('data-list', 'today');
  await expect(row('Vortrag')).toBeVisible();
  await expect(page.getByTestId('tasks-late')).toBeVisible();

  // Nur diese Datenbank: andere Tests legen auch Aufgaben an
  await page.locator(`[data-testid="tasks-source"][data-title="${name}"]`).click();
  await list('overdue').click();
  await expect(row('Bericht')).toBeVisible();

  // Abhaken und zurückholen
  await row('Bericht').getByTestId('task-check').click();
  await expect(row('Bericht')).toHaveCount(0);
  await expect(page.getByTestId('tasks-empty')).toBeVisible();
  await list('done').click();
  await expect(row('Bericht')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).first().click();
  await expect(row('Bericht')).toHaveCount(0);

  // Auf "Heute" ziehen
  await list('inbox').click();
  const target = (await list('today').boundingBox())!;
  await drag(row('Idee'), { x: target.x + 60, y: target.y + 16 }, { x: 200, y: 12 });
  await expect(row('Idee')).toHaveCount(0);
  await list('today').click();
  await expect(row('Idee')).toBeVisible();

  // Mehrere auswählen und auf morgen legen
  for (const title of ['Idee', 'Vortrag']) {
    await row(title).hover();
    await row(title).getByTestId('task-select').click();
  }
  await expect(page.getByTestId('tasks-bulk')).toContainText('2 ausgewählt');
  await page.getByTestId('tasks-bulk-date').click();
  await page.getByTestId('schedule-tomorrow').click();
  await expect(row('Idee')).toHaveCount(0);
  await list('upcoming').click();
  const tomorrow = page.locator(`[data-testid="tasks-group-section"][data-group="${day(1)}"]`);
  await expect(tomorrow.getByTestId('task-row')).toHaveCount(2);

  // Auf einen anderen Tag ziehen
  const later = page.locator(`[data-testid="tasks-group-section"][data-group="${day(3)}"]`);
  const box = (await later.boundingBox())!;
  await drag(row('Idee'), { x: box.x + 200, y: box.y + box.height / 2 }, { x: 200, y: 12 });
  await expect(later.getByTestId('task-row')).toHaveCount(1);

  // Tastatur: hinunter, Datum, auswählen, abhaken
  await list('inbox').click();
  await page.mouse.move(5, 5);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('x');
  await expect(row('Skizze')).toHaveAttribute('data-selected', 'true');
  await page.keyboard.press('d');
  await page.getByTestId('schedule-nextWeek').click();
  await expect(row('Skizze')).toHaveCount(0);
  await page.getByTestId('tasks-reset').click();

  // Schnell anlegen: Angaben werden erkannt
  await list('inbox').click();
  await page.keyboard.press('n');
  await page.getByTestId('tasks-add').fill(`Vokabeln ${RUN} morgen 17 Uhr !hoch`);
  await expect(page.getByTestId('tasks-add-preview')).toContainText('17:00');
  await page.keyboard.press('Enter');
  await list('upcoming').click();
  await expect(tomorrow.locator(row('Vokabeln'))).toContainText('17:00');
  await page.getByTestId('tasks-search').fill(`vokabeln ${RUN}`);
  await expect(page.getByTestId('task-row')).toHaveCount(1);
  await expect(row('Vokabeln')).toContainText('Hoch');
});
