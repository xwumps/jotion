import { expect, test, type Page } from '@playwright/test';

/** Planen: Mein Tag */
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
