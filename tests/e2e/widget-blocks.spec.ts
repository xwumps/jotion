import { expect, test, type Browser, type Page } from '@playwright/test';

/** Extra-Blöcke: Reiter, Countdown, Fortschritt, Quiz, Sprachnotiz. Läuft allein oder nach den anderen. */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);

let page: Page;
let ws = '';

const editor = () => page.getByTestId('editor');
const saved = () =>
  expect(page.getByTestId('save-status')).toHaveAttribute('data-state', 'saved', {
    timeout: 15_000,
  });

async function login(browser: Browser) {
  const p = await browser.newPage({ locale: 'de-DE' });
  await p.goto('/');
  await p.waitForURL(/\/setup$|\/login|\/w\//);
  await p.waitForLoadState('networkidle');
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
  return p;
}

/** Neue private Seite über die API, geöffnet und mit dem Cursor im Inhalt */
async function newPage(title: string) {
  const res = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { scope: 'PRIVATE', title: `${title} ${RUN}` },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(res.ok()).toBe(true);
  const { id } = (await res.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  await editor().click();
  await expect(editor()).toBeFocused();
  return id;
}

async function slash(command: string) {
  await page.keyboard.type(`/${command}`);
  await expect(page.getByTestId('slash-menu')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('slash-menu')).toHaveCount(0);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  page = await login(browser);
  ws = page.url().split('/w/')[1]!;
});
test.afterAll(() => page.close());

test('Reiter: schreiben, wechseln, anlegen, sortieren, löschen, rückgängig', async () => {
  const id = await newPage('Reiter');
  await page.keyboard.type('/');
  await expect(page.getByTestId('slash-menu')).toContainText('Extras');
  await page.keyboard.type('reiter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Mathe am Montag');
  const open = editor().locator('.jt-tab.is-active');
  await expect(open).toHaveText('Mathe am Montag');

  // Wechseln nimmt den Cursor mit
  await page.getByTestId('tab-1').click();
  await expect(editor().getByText('Mathe am Montag')).toBeHidden();
  await page.keyboard.type('Sport am Dienstag');
  await expect(open).toHaveText('Sport am Dienstag');

  // Neuer Reiter: Name eintippen, Enter führt in den Inhalt
  await page.getByTestId('tab-add').click();
  await page.getByTestId('tab-rename').fill('Mittwoch');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Musik');
  await expect(page.getByTestId('tab-2')).toHaveText('Mittwoch');
  await expect(open).toHaveText('Musik');
  await page.getByTestId('tab-0').dblclick();
  await page.getByTestId('tab-rename').fill('Montag');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tab-0')).toHaveText('Montag');

  // Ziehen mit der Maus und Verschieben über das Menü
  const from = (await page.getByTestId('tab-2').boundingBox())!;
  const to = (await page.getByTestId('tab-0').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 4, to.y + 10, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('tab-0')).toHaveText('Mittwoch');
  await expect(page.getByTestId('tab-0')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('tab-menu').click();
  await page.getByRole('menuitem', { name: 'Nach rechts' }).click();
  await expect(page.getByTestId('tab-1')).toHaveText('Mittwoch');

  // Yjs fasst Änderungen innerhalb einer halben Sekunde zu einem Schritt zusammen
  await page.waitForTimeout(700);
  await page.getByTestId('tab-menu').click();
  await page.getByRole('menuitem', { name: 'Reiter löschen' }).click();
  await expect(page.getByTestId('tabs-bar').getByRole('tab')).toHaveCount(2);
  await editor().focus();
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('tabs-bar').getByRole('tab')).toHaveCount(3);
  await saved();

  // Nach dem Neuladen ist wieder der erste offen; die Suche öffnet den passenden Reiter
  await page.reload();
  await expect(open).toHaveText('Mathe am Montag');
  await editor().click();
  await page.keyboard.press('Control+h');
  await page.keyboard.type('Musik');
  await expect(open).toHaveText('Musik');

  // Druckansicht: alle Reiter untereinander, Namen als Überschrift
  await page.goto(`/print/${id}`);
  const print = page.getByTestId('print-content');
  await expect(print.getByText('Mathe am Montag')).toBeVisible();
  await expect(print.getByText('Musik')).toBeVisible();
  await expect(print.getByTestId('tabs-bar')).toBeHidden();
});

test('Reiter: offener Reiter ist nur lokal, Blockgriff verschiebt und dupliziert', async ({
  browser,
}) => {
  await newPage('Lokal');
  await page.keyboard.type('Davor');
  await page.keyboard.press('Enter');
  await slash('reiter');
  await page.keyboard.type('Eins');
  await saved();
  const other = await login(browser);
  await other.goto(page.url());
  await expect(other.getByTestId('tab-0')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('tab-1').click();
  await page.keyboard.type('Zwei');
  await expect(other.locator('.jt-tab', { hasText: 'Zwei' })).toBeAttached();
  await expect(other.getByTestId('tab-0')).toHaveAttribute('aria-selected', 'true');
  await other.close();

  // Block am Griff über den ersten Absatz ziehen, dann duplizieren
  const firstBlock = editor().locator('> *').first();
  await expect(firstBlock).toHaveText('Davor');
  await page.getByTestId('tabs-bar').hover();
  const grip = (await page.getByTestId('block-menu-trigger').boundingBox())!;
  const above = (await firstBlock.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(above.x + 60, above.y + 12, { steps: 8 });
  await page.mouse.move(above.x + 60, above.y + 2, { steps: 4 });
  await page.mouse.up();
  await expect(firstBlock.getByTestId('tabs-bar')).toBeVisible();
  await expect(page.getByTestId('tabs-bar')).toHaveCount(1);
  await page.getByTestId('tabs-bar').hover();
  await page.getByTestId('block-menu-trigger').click();
  await page.getByRole('menuitem', { name: 'Duplizieren' }).click();
  await expect(page.getByTestId('tabs-bar')).toHaveCount(2);
  // Die Kopie hat eigene IDs, ihr offener Reiter ist unabhängig
  const second = page.getByTestId('tabs-bar').nth(1);
  await second.getByTestId('tab-0').click();
  await expect(page.getByTestId('tabs-bar').first().getByTestId('tab-1')).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('Countdown und Fortschritt', async () => {
  await newPage('Ziele');
  await slash('countdown');
  await page.getByTestId('countdown-title').fill('Sommerferien');
  await page.getByTestId('countdown-date').click();
  await page.getByTestId('calendar-picker-next').click();
  await page.locator('[data-day$="-15"]').first().click();
  await page.getByTestId('widget-color-green').click();
  await page.keyboard.press('Escape');
  const target = await page.evaluate(() => {
    const n = new Date();
    return Math.round(
      (Date.UTC(n.getFullYear(), n.getMonth() + 1, 15) -
        Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) /
        86_400_000,
    );
  });
  await expect(page.getByTestId('countdown-number')).toHaveText(String(target));
  // Vergangener Tag
  await page.getByTestId('countdown-date').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Heute' }).click();
  await page.locator('[data-day][class*="c-red"]').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('countdown-number')).toHaveText('Heute');

  await editor().focus();
  await page.keyboard.press('Control+End');
  await slash('fortschritt');
  await page.getByTestId('progress-title').fill('Referat');
  await page.getByTestId('progress-slider').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('progress-value')).toHaveText('3 %');
  await page.getByTestId('progress').hover();
  await page.getByTestId('progress-settings').click();
  await page.getByTestId('progress-mode-tasks').click();
  await page.getByTestId('progress-shape-ring').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('progress-tasks')).toContainText('noch keine To-dos');

  // Live aus den To-dos
  await editor().focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('[] Quellen suchen');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Folien bauen');
  await expect(page.getByTestId('progress-tasks')).toContainText('0 von 2');
  await editor().locator('li[data-checked] input[type="checkbox"]').first().check();
  await expect(page.getByTestId('progress-value')).toHaveText('50 %');
  await saved();
  await page.reload();
  await expect(page.getByTestId('progress-value')).toHaveText('50 %');
  await expect(page.getByTestId('countdown-title')).toHaveValue('Sommerferien');
});

test('Quiz: anlegen, beantworten, Antworten bleiben lokal', async ({ browser }) => {
  test.setTimeout(60_000);
  await newPage('Quiz');
  await slash('quiz');
  await page.keyboard.type('Was ist die Hauptstadt von Frankreich?');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Lyon');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('Paris');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('Nizza');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type(`Sitz der Regierung ${RUN}`);
  const answer = (name: string) => page.getByTestId('quizAnswer').filter({ hasText: name });
  await answer('Paris').getByTestId('quiz-correct').click();
  await expect(answer('Paris')).toHaveAttribute('data-marked', 'true');
  await saved();

  // Fertiges Quiz öffnet nach dem Neuladen zum Beantworten, ohne die Lösung zu zeigen
  await page.reload();
  await expect(page.getByTestId('quiz')).toHaveAttribute('data-mode', 'answer');
  await expect(page.getByTestId('quizExplanation')).toBeHidden();
  await answer('Lyon').click();
  await expect(page.getByTestId('quiz-result')).toHaveText('Leider falsch');
  await expect(answer('Paris')).toHaveAttribute('data-result', 'right');
  await expect(page.getByTestId('quizExplanation')).toBeVisible();
  await page.getByTestId('quiz-again').click();
  await answer('Paris').click();
  await expect(page.getByTestId('quiz-result')).toHaveText('Richtig!');

  // Zwei richtige Antworten: erst wählen, dann prüfen
  await page.getByTestId('quiz-mode-edit').click();
  await answer('Nizza').getByTestId('quiz-correct').click();
  await page.getByTestId('quiz-mode-answer').click();
  await answer('Paris').click();
  await answer('Nizza').click();
  await page.getByTestId('quiz-check').click();
  await expect(page.getByTestId('quiz-result')).toHaveText('Richtig!');
  await saved();
  await page.reload();
  await expect(page.getByTestId('quiz-result')).toHaveCount(0);

  // Gast über einen Leselink: beantworten ja, bearbeiten nein
  await page.getByTestId('share-button').click();
  await page.getByTestId('share-link-create').click();
  const link = await page.getByTestId('share-link-url').inputValue();
  await page.keyboard.press('Escape');
  const guest = await browser.newPage({ locale: 'de-DE' });
  await guest.goto(new URL(link).pathname);
  const guestAnswer = (name: string) => guest.getByTestId('quizAnswer').filter({ hasText: name });
  await expect(guest.getByTestId('quiz-mode-edit')).toHaveCount(0);
  await guestAnswer('Lyon').click();
  await guest.getByTestId('quiz-check').click();
  await expect(guest.getByTestId('quiz-result')).toHaveText('Leider falsch');
  await expect(guest.getByTestId('quizExplanation')).toBeVisible();
  await guest.close();
  await expect(page.getByTestId('quiz-result')).toHaveCount(0);

  // Der Text steht in der Suche
  await expect(async () => {
    const res = await page.request.get(
      `/api/workspaces/${ws}/search/content?q=${encodeURIComponent(`Regierung ${RUN}`)}`,
    );
    expect(await res.text()).toContain(`Quiz ${RUN}`);
  }).toPass({ timeout: 20_000 });
});

test('Sprachnotiz: aufnehmen, hochladen, verständlicher Hinweis ohne Mikrofon', async () => {
  // Ton aus dem Browser statt eines echten Mikrofons
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      if (localStorage.getItem('e2e:mic') === 'denied')
        throw new DOMException('nein', 'NotAllowedError');
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const out = ctx.createMediaStreamDestination();
      osc.connect(out);
      osc.start();
      return out.stream;
    };
  });
  await newPage('Sprachnotiz');
  await slash('sprachnotiz');
  await expect(page.getByTestId('voice-note')).toHaveAttribute('data-phase', 'recording');
  await expect(page.getByTestId('voice-time')).toHaveText('0:01');
  await page.getByTestId('voice-pause').click();
  await expect(page.getByTestId('voice-note')).toHaveAttribute('data-phase', 'paused');
  await page.getByTestId('voice-pause').click();
  await page.getByTestId('voice-stop').click();
  await expect(page.getByTestId('audio-block')).toHaveAttribute('src', /^\/api\/files\//);
  await expect(page.getByTestId('voice-note')).toHaveCount(0);
  await saved();
  await page.reload();
  await expect(page.getByTestId('audio-block')).toBeVisible();
  // Die Datei lässt sich wirklich abspielen
  await expect
    .poll(() => page.getByTestId('audio-block').evaluate((a: HTMLAudioElement) => a.readyState))
    .toBeGreaterThan(0);

  await page.evaluate(() => localStorage.setItem('e2e:mic', 'denied'));
  await newPage('Ohne Mikrofon');
  await slash('sprachnotiz');
  await expect(page.getByTestId('voice-problem')).toContainText('Kein Zugriff auf das Mikrofon');
  await page.evaluate(() => localStorage.removeItem('e2e:mic'));
  await page.getByTestId('voice-retry').click();
  await expect(page.getByTestId('voice-note')).toHaveAttribute('data-phase', 'recording');
  await page.getByTestId('voice-discard').click();
  await expect(page.getByTestId('voice-note')).toHaveCount(0);
  await expect(editor().locator('[data-type="audio"]')).toHaveCount(0);
});

test('Eingefügte Datei wird nach dem Hochladen ein fertiger Block', async () => {
  await newPage('Datei');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['PK\x03\x04abc'], 'aufgaben.zip', { type: 'application/zip' }));
    document
      .querySelector('.ProseMirror')!
      .dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
      );
  });
  await expect(page.getByTestId('file-block')).toContainText('aufgaben.zip');
  await expect(page.getByTestId('media-placeholder')).toHaveCount(0);
});

test('Kopieren und Einfügen erhält Reiter und Quiz', async () => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await newPage('Kopie');
  await slash('quiz');
  await page.keyboard.type('Wie viele Beine hat eine Spinne?');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Acht');
  await page.getByTestId('quiz-correct').first().click();
  await editor().focus();
  await page.keyboard.press('Control+End');
  await slash('reiter');
  await page.keyboard.type('Im Reiter');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await newPage('Ziel');
  await page.keyboard.press('Control+v');
  await expect(page.getByTestId('quizQuestion')).toHaveText('Wie viele Beine hat eine Spinne?');
  await expect(page.getByTestId('quizAnswer').first()).toContainText('Acht');
  await expect(page.getByTestId('tabs-bar').getByRole('tab')).toHaveText(['Reiter 1', 'Reiter 2']);
  await expect(editor().locator('.jt-tab.is-active')).toHaveText('Im Reiter');
});
