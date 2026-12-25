import { expect, test, type Page } from '@playwright/test';
import { FakeUntis } from '../../packages/integrations/src/testing/fake-untis';

/**
 * Schule: WebUntis-Verbindung in den Integrationen und der Bereich "Schule".
 *
 * Der zweite Test braucht einen Fake-WebUntis-Server, den der Test selbst auf
 * JOTION_E2E_UNTIS_PORT startet; die API muss dafür mit
 * JOTION_INTEGRATION_ENDPOINTS={"webuntis":"http://127.0.0.1:<Port>"} und
 * JOTION_SSRF_ALLOWLIST=127.0.0.1 laufen (lokale E2E ohne Docker). Im Docker-Stack entfällt er;
 * Anmeldung, Abgleich und Verknüpfungen prüfen dort die API-Tests.
 */
const UNTIS_PORT = Number(process.env.JOTION_E2E_UNTIS_PORT ?? 0);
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
  page = await browser.newPage({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1280, height: 900 },
  });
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

test('WebUntis: Felder und Hinweis bei Adresse ohne Schule', async () => {
  await page.goto(`/w/${ws}/settings/integrations`);
  await page.getByTestId('integration-add').click();
  await page.getByTestId('integration-type-webuntis').click();
  await expect(page.getByTestId('integration-test')).toBeDisabled();
  await page
    .getByTestId('integration-field-loginUrl')
    .fill('https://beispiel.webuntis.com/WebUntis/');
  await page.getByTestId('integration-field-username').fill('alex');
  await page.getByTestId('integration-field-password').fill('geheim');
  await page.getByTestId('integration-test').click();
  await expect(page.getByRole('alert')).toContainText('school=');
  await page.keyboard.press('Escape');
});

test('WebUntis: Bereich Schule anlegen', async () => {
  test.skip(!UNTIS_PORT, 'braucht JOTION_E2E_UNTIS_PORT und eine passend gestartete API');
  test.setTimeout(90_000);
  const untis = new FakeUntis();
  const day = (offset: number) =>
    Number(new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10).replace(/-/g, ''));
  untis.subjects = [{ id: 1, name: 'M', longName: `Mathematik ${RUN}` }];
  untis.periods = [
    {
      id: 1,
      date: day(1),
      startTime: 800,
      endTime: 845,
      su: [{ id: 1, name: 'M' }],
      te: [{ id: 10, name: 'MUE', longname: 'Müller' }],
      ro: [{ id: 5, name: 'R101' }],
      code: 'cancelled',
    },
    {
      id: 2,
      date: day(2),
      startTime: 800,
      endTime: 845,
      su: [{ id: 1, name: 'M' }],
      te: [{ id: 10, name: 'MUE', longname: 'Müller' }],
      ro: [{ id: 5, name: 'R101' }],
    },
  ];
  await untis.start(UNTIS_PORT);
  try {
    await page.goto(`/w/${ws}/settings/integrations`);
    await page.getByTestId('integration-add').click();
    await page.getByTestId('integration-type-webuntis').click();
    await page
      .getByTestId('integration-field-loginUrl')
      .fill('https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium');
    await page.getByTestId('integration-field-username').fill('alex');
    await page.getByTestId('integration-field-password').fill('geheim');
    await page.getByTestId('integration-test').click();
    await expect(page.getByTestId('integration-test-result')).toBeVisible();
    await page.getByTestId('integration-save').click();

    const setup = page.getByTestId('school-setup');
    await expect(setup).toBeVisible();
    await setup.getByTestId('school-setup-create').click();
    // Seite "Schule" mit den Datenbanken öffnet sich
    await page.waitForURL(/\/w\/[0-9a-f-]+\/p\/[0-9a-f-]+$/, { timeout: 30_000 });

    // Stundenplan: zeigt die Woche mit dem nächsten Schultag (die Stunde morgen fällt aus)
    const plan = page.getByTestId('school-timetable');
    // Über den Namen für Screenreader: Mit Stunden am Wochenende sind die Spalten schmal und
    // zeigen nur das Kürzel
    const lesson = plan.locator(
      `[data-testid="timetable-lesson"][aria-label^="Mathematik ${RUN}"]`,
    );
    await expect(lesson.last()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('school-now')).toContainText('08:00');
    await plan.getByTestId('timetable-next').click();
    await expect(plan.getByTestId('timetable-empty')).toBeVisible();
    await plan.getByTestId('timetable-jump').click();

    // Stunde antippen: Hausaufgabe eintragen, sie steht in der Karte und lässt sich abhaken
    await lesson.last().click();
    await page.getByTestId('lesson-homework-input').fill(`Seite 12 ${RUN}`);
    await page.getByTestId('lesson-homework-save').click();
    const homework = page
      .getByTestId('school-homework-item')
      .filter({ hasText: `Seite 12 ${RUN}` });
    await expect(homework).toBeVisible();
    await homework.getByTestId('school-homework-done').click();
    await expect(homework).toHaveCount(0);

    // Karten auf der Startseite
    const school = page.url();
    await page.getByTestId('school-add-to-home').click();
    await expect(page.getByTestId('school-add-to-home')).toHaveCount(0);
    await page.goto(`/w/${ws}`);
    await expect(page.locator('[data-testid=widget][data-type=timetable]')).toBeVisible();
    await expect(page.getByTestId('timetable-lesson').first()).toBeVisible();

    // Handy: ein Tag mit Wochentagen zum Umschalten
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(school);
    await expect(page.getByTestId('timetable-day-tab')).not.toHaveCount(0);
    await expect(page.getByTestId('timetable-day')).toHaveCount(1);
    await page.setViewportSize({ width: 1280, height: 900 });

    // Kalender: die Stunde von übermorgen steht zwischen den Terminen und lässt sich ausblenden
    await page.goto(`/w/${ws}/tools/calendar`);
    await page.getByTestId('cal-view-day').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const inCalendar = page.getByTestId('cal-time-grid').getByTestId('timetable-lesson');
    await expect(inCalendar).toHaveCount(1);
    await page.locator('[data-testid="cal-source-toggle"][data-title="Stundenplan"]').click();
    await expect(inCalendar).toHaveCount(0);
    await page.locator('[data-testid="cal-source-toggle"][data-title="Stundenplan"]').click();

    // Quellen sind verbunden: der Hinweis verschwindet
    await page.goto(`/w/${ws}/settings/integrations`);
    await expect(page.getByTestId('integration-card').first()).toBeVisible();
    await expect(page.getByTestId('school-setup')).toHaveCount(0);

    // Hinweise bei Entfall und Vertretung: an, lassen sich ausschalten
    const notify = page.getByTestId('school-notify-toggle');
    await expect(notify).toBeChecked();
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().includes('/api/school-areas/'),
    );
    await notify.click();
    expect((await saved).ok()).toBe(true);
    await expect(notify).not.toBeChecked();
    await page.getByTestId('school-evening').selectOption('19');
    await expect(page.getByTestId('school-evening')).toBeEnabled();
    await page.reload();
    await expect(page.getByTestId('school-evening')).toHaveValue('19');

    // Hausaufgabe aus der Stunde: fällig zur nächsten Mathestunde (übermorgen)
    const conns = (await (await page.request.get(`/api/workspaces/${ws}/integrations`)).json()) as {
      sources: { remoteId: string; targetDatabaseId: string | null }[];
    }[];
    const target = (id: string) =>
      conns.flatMap((c) => c.sources).find((s) => s.remoteId === id && s.targetDatabaseId)!
        .targetDatabaseId!;
    const lessonRows = (await (
      await page.request.post(`/api/databases/${target('lessons')}/query`, { data: {} })
    ).json()) as { rows: { id: string }[] };
    const subjectRows = (await (
      await page.request.post(`/api/databases/${target('subjects')}/query`, { data: {} })
    ).json()) as { rows: { id: string; title: string }[] };
    await page.goto(`/w/${ws}/p/${lessonRows.rows[0]!.id}`);
    await page.getByTestId('school-add-homework').click();
    await expect(page.getByText('Hausaufgabe angelegt')).toBeVisible();
    await page.waitForURL((u) => !u.pathname.endsWith(lessonRows.rows[0]!.id));
    await expect(page.getByTestId('page-title')).toHaveValue('Hausaufgabe');
    await expect(page.getByText(`Mathematik ${RUN}`).first()).toBeVisible();

    // Fach: Notenschnitt und Notenrechner
    const fach = subjectRows.rows.find((r) => r.title === `Mathematik ${RUN}`)!;
    await page.goto(`/w/${ws}/p/${fach.id}`);
    await expect(page.getByTestId('school-grade-average')).toHaveText('noch keine Noten');
    await page.getByTestId('school-calc-target').fill('2');
    await expect(page.getByTestId('school-calc-result')).toContainText('2.00');
  } finally {
    await untis.stop();
  }
});
