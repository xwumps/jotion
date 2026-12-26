import { expect, test, type Page } from '@playwright/test';

/** Familienplaner: Personen, Termine in einer Zeile, Reihe ändern, Aufgaben mit Sternen, Wandansicht */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);
const MIA = `Mia${RUN}`;
const TOM = `Tom${RUN}`;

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

interface Family {
  people: { id: string; name: string; stars: number }[];
  events: { id: string }[];
  chores: { id: string }[];
  rewards: { id: string }[];
  notes: { id: string }[];
}
const today = (p: Page) =>
  p.evaluate(() => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });
const load = async (p: Page, ws: string) => {
  const day = await today(p);
  const res = await p.request.get(`/api/workspaces/${ws}/family?from=${day}&to=${day}`);
  return (await res.json()) as Family;
};
/** Leerer Planer, damit jeder Test (auch beim zweiten Anlauf) gleich beginnt */
async function reset(p: Page, ws: string) {
  const data = await load(p, ws);
  for (const part of ['people', 'events', 'chores', 'rewards', 'notes'] as const)
    for (const { id } of data[part]) await p.request.delete(`/api/family/${part}/${id}`);
}
async function add(p: Page, ws: string, part: string, body: object): Promise<string> {
  const res = await p.request.post(`/api/workspaces/${ws}/family/${part}`, { data: body });
  expect(res.ok(), await res.text()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

test('Einrichten, Termin in einer Zeile, einen Tag der Reihe ändern', async ({ page }) => {
  const ws = await loginOwner(page);
  await reset(page, ws);
  await page.goto(`/w/${ws}/tools/family`);
  // Mitglied mit einem Klick, Kinder ohne Konto per Name
  await page.getByTestId('family-setup-member').filter({ hasText: OWNER.name }).click();
  for (const name of [MIA, TOM]) {
    await expect(page.getByTestId('family-setup-name')).toHaveValue('');
    await page.getByTestId('family-setup-name').fill(name);
    await page.getByTestId('family-setup-add').click();
    await expect(page.getByTestId('family-setup').getByText(name)).toBeVisible();
  }
  await page.getByTestId('family-setup-done').click();
  await expect(page.getByTestId('family-person')).toHaveCount(3);

  await page.getByTestId('family-quick-input').fill(`${MIA} Schwimmen jeden Dienstag 17:00-18:00`);
  await expect(page.getByTestId('family-quick-preview')).toContainText('Schwimmen');
  await expect(page.getByTestId('family-quick-preview')).toContainText('Jede Woche');
  await page.getByTestId('family-quick-input').press('Enter');
  await expect(page.getByTestId('family-quick-input')).toHaveValue('');
  const cell = (name: string) =>
    page.locator(`[data-testid="family-cell"][data-name="${name}"]`).getByTestId('family-event');
  await expect(cell(MIA)).toHaveCount(1);
  await expect(cell(MIA)).toContainText('17:00–18:00');
  await expect(cell(TOM)).toHaveCount(0);

  // Nur dieses eine Mal später, mit Begleitung; nächste Woche bleibt es wie immer
  await cell(MIA).click();
  await page.getByTestId('family-event-start').fill('18:00');
  await page.getByTestId('family-event-end').fill('19:00');
  await page.getByTestId('family-event-helper').getByRole('button', { name: TOM }).click();
  await page.getByTestId('family-event-save').click();
  await expect(cell(MIA)).toContainText('18:00–19:00');
  await expect(cell(TOM)).toContainText(`Mit ${MIA}: Schwimmen`);
  await page.getByTestId('family-next').click();
  await expect(cell(MIA)).toContainText('17:00–18:00');
  await expect(cell(TOM)).toHaveCount(0);

  // Ganze Reihe löschen
  await cell(MIA).click();
  await page.getByTestId('family-scope-all').click();
  await page.getByTestId('family-event-remove').click();
  await page.getByTestId('family-event-remove').click();
  await expect(cell(MIA)).toHaveCount(0);
});

test('Aufgaben reihum, Sterne sammeln und einlösen, Pinnwand und Wandansicht', async ({ page }) => {
  const ws = await loginOwner(page);
  await reset(page, ws);
  const mia = await add(page, ws, 'people', { name: MIA, color: 'pink' });
  await add(page, ws, 'people', { name: TOM, color: 'green' });
  await page.goto(`/w/${ws}/tools/family?tab=chores`);

  await page.getByTestId('family-preset-trash').click();
  const people = page.getByTestId('family-chore-people');
  await people.getByRole('button', { name: MIA }).click();
  await people.getByRole('button', { name: TOM }).click();
  await page.getByTestId('family-chore-save').click();
  const card = (name: string) => page.locator(`[data-testid="family-chores"][data-name="${name}"]`);
  const duty = card(MIA).getByTestId('family-duty');
  await expect(duty).toHaveCount(1);
  // Reihum: Tom ist erst beim nächsten Mal dran
  await expect(card(TOM).getByTestId('family-duty')).toHaveCount(0);
  await duty.click();
  await expect(duty).toHaveAttribute('data-done', 'true');
  await expect(card(MIA).getByTestId('family-stars')).toContainText('2');

  await page.getByTestId('family-reward-new').click();
  await page.getByTestId('family-reward-title').fill('Kino');
  await page.getByTestId('family-reward-cost').fill('2');
  await page.getByTestId('family-reward-save').click();
  await page.getByTestId('family-redeem').click();
  await page.getByRole('menuitem', { name: MIA }).click();
  await expect(page.getByTestId('family-redeemed')).toContainText('Kino');
  await expect(card(MIA).getByTestId('family-stars')).toContainText('0');
  await page.getByTestId('family-redeem-undo').click();
  await expect(page.getByTestId('family-redeemed')).toHaveCount(0);
  await expect(card(MIA).getByTestId('family-stars')).toContainText('2');

  await page.getByTestId('family-tab-board').click();
  await page.getByTestId('family-new').click();
  await page.getByTestId('family-note-text').fill('Schlüssel liegt beim Nachbarn');
  await page.getByTestId('family-note-save').click();
  await expect(page.getByTestId('family-note')).toContainText('Schlüssel');

  const day = await today(page);
  await add(page, ws, 'events', { title: 'Zahnarzt', personIds: [mia], day, startTime: '14:30' });
  await page.getByTestId('family-wall-open').click();
  const wall = page.getByTestId('family-wall');
  const own = wall.locator(`[data-testid="family-wall-person"][data-name="${MIA}"]`);
  await expect(own.getByTestId('family-event')).toContainText('Zahnarzt');
  await expect(wall.getByTestId('family-note')).toBeVisible();
  // Auch an der Wand abhaken
  await own.getByTestId('family-duty').click();
  await expect(own.getByTestId('family-duty')).toHaveAttribute('data-done', 'false');
  await page.getByTestId('family-wall-close').click();
  await expect(wall).toHaveCount(0);

  // Im Kalender und in "Mein Tag" steht der Termin auch
  await page.goto(`/w/${ws}/tools/calendar`);
  await page.getByTestId('cal-view-list').click();
  const entry = page.locator(`[data-title="Zahnarzt (${MIA})"]`).first();
  await expect(entry).toBeVisible();
  await page.goto(`/w/${ws}/tools/today`);
  await expect(page.getByTestId('today-family').filter({ hasText: 'Zahnarzt' })).toBeVisible();
});

test('Auf dem Handy Tag für Tag, ohne seitliches Scrollen', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const ws = await loginOwner(page);
  await reset(page, ws);
  const mia = await add(page, ws, 'people', { name: MIA, color: 'pink' });
  const day = await today(page);
  await add(page, ws, 'events', { title: `Turnen ${RUN}`, personIds: [mia], day });
  await page.goto(`/w/${ws}/tools/family`);
  await expect(page.locator('[data-testid="family-day"]')).toHaveCount(7);
  const now = page.locator('[data-testid="family-day"][data-today="true"]');
  await expect(now.getByTestId('family-event')).toContainText(`Turnen ${RUN}`);
  await now.getByTestId('family-add').tap();
  await page.getByTestId('family-event-title').fill(`Oma ${RUN}`);
  await page.getByTestId('family-event-save').tap();
  await expect(now.getByTestId('family-event')).toHaveCount(2);
  for (const tab of ['week', 'chores', 'board']) {
    await page.getByTestId(`family-tab-${tab}`).tap();
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra).toBeLessThanOrEqual(0);
  }
  await context.close();
});
