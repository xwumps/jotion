import { expect, test, type Page } from '@playwright/test';

/** Lernen: Karteikarten auf Seiten, Lernmodus mit Tastatur, Import, Lernplan */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);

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

test('Karteikarten: Stapel anlegen, eintragen, importieren und lernen', async ({ page }) => {
  const ws = await loginOwner(page);
  const name = `Englisch ${RUN}`;
  await page.goto(`/w/${ws}/tools/cards`);
  await page.getByTestId('cards-new-deck').click();
  await page.getByTestId('cards-create-deck').click();
  await page.getByTestId('cards-deck-name').fill(name);
  await page.getByTestId('cards-deck-create').click();

  // Nach dem Anlegen gleich Karten eintragen; der Dialog bleibt offen
  await page.getByTestId('cards-front').fill('to borrow');
  await page.getByTestId('cards-back').fill('sich etwas leihen');
  await page.getByTestId('cards-back').press('Control+Enter');
  await expect(page.getByTestId('cards-added')).toHaveText('1 Karte hinzugefügt');
  await expect(page.getByTestId('cards-front')).toHaveValue('');
  await page.getByTestId('cards-tab-import').click();
  await page.getByTestId('cards-import-text').fill('house\tHaus\ntree\tBaum\nohne Antwort');
  await expect(page.getByTestId('cards-preview')).toContainText('2 Karten erkannt');
  await expect(page.getByTestId('cards-preview')).toContainText('1 Zeile ohne Antwort');
  await page.getByTestId('cards-import').click();
  await expect(page.getByTestId('cards-add')).toHaveCount(0);
  const row = page.getByTestId(`cards-deck-${name}`);
  await expect(row).toContainText('3 Karten');
  await expect(row).toContainText('3 neu');

  // Lernen mit der Tastatur
  await row.click();
  await expect(page.getByTestId('card-front')).toHaveText('to borrow');
  await expect(page.getByTestId('card-back')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('card-back')).toHaveText('sich etwas leihen');
  await expect(page.getByTestId('rate-1')).toContainText('1 Min.');
  await page.keyboard.press('4');
  await expect(page.getByTestId('card-front')).toHaveText('house');
  await expect(page.getByTestId('learn-progress')).toHaveText('1 / 3');
  // Zurücknehmen zeigt die Karte samt Antwort noch einmal
  await page.keyboard.press('z');
  await expect(page.getByTestId('card-back')).toHaveText('sich etwas leihen');
  await expect(page.getByTestId('learn-progress')).toHaveText('0 / 3');
  await page.keyboard.press('1');
  for (const front of ['house', 'tree', 'to borrow']) {
    await expect(page.getByTestId('card-front')).toHaveText(front);
    await page.getByTestId('card-reveal').click();
    await page.getByTestId('rate-4').click();
  }
  await expect(page.getByTestId('cards-summary')).toContainText('3 Karten');
  await page.getByTestId('cards-overview').click();
  await expect(row).toContainText('3 Karten');
  await expect(row).not.toContainText('neu');
  await expect(page.getByTestId('cards-streak')).toHaveText('1 Tag in Folge');

  // Üben ohne Wertung geht immer
  await page.getByTestId(`cards-menu-${name}`).click();
  await page.getByTestId('cards-practice').click();
  await expect(page.getByTestId('card-front')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('card-back')).toBeVisible();
  await expect(page.getByTestId('rate-4')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(row).toBeVisible();
});

test('Karteikarten: aus einer normalen Seite über das Seitenmenü', async ({ page }) => {
  const ws = await loginOwner(page);
  const created = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Bio ${RUN}`, scope: 'PRIVATE' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.locator('.ProseMirror').first();
  await editor.click();
  await page.keyboard.type('Baustein der DNA ::: Nukleotid');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/karteikarte');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Wo liegt die DNA?');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Im Zellkern');
  await expect(page.getByTestId('page-learn')).toHaveCount(0);
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await page.getByTestId('page-deck').click();
  await page.keyboard.press('Escape');
  await page.getByTestId('page-learn').click();
  await expect(page.getByTestId('card-front')).toHaveText('Baustein der DNA');
  await expect(page.getByTestId('learn-progress')).toHaveText('0 / 3');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('card-back')).toHaveText('Nukleotid');
  await page.keyboard.press('3');
  await expect(page.getByTestId('card-front')).toHaveText('Wo liegt die DNA?');
});

test('Lernplan: Klausur eintragen, Vorschau anpassen, übernehmen', async ({ page }) => {
  const ws = await loginOwner(page);
  const exam = `Bio-Klausur ${RUN}`;
  await page.goto(`/w/${ws}/tools/study`);
  await expect(page.getByTestId('study-hint')).toBeVisible();
  await page.getByTestId('study-title').fill(exam);
  const d = new Date();
  d.setDate(d.getDate() + 10);
  await page.getByTestId('study-date').click();
  const field = page.getByRole('textbox', { name: 'Datum der Klausur' });
  await field.fill(`${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`);
  await field.press('Enter');
  for (const topic of ['Zellatmung', 'Genetik', 'Ökologie']) {
    await page.getByTestId('study-topic-input').fill(topic);
    await page.getByTestId('study-topic-input').press('Enter');
  }
  await expect(page.getByTestId('study-topic')).toHaveCount(3);
  // Jeden Tag lernen: 10 Tage bis zur Klausur, der letzte ist Wiederholung
  await page.getByTestId('study-weekday-0').click();
  const entries = page.getByTestId('study-entry');
  await expect(entries).toHaveCount(10);
  await expect(entries.last().getByRole('textbox')).toHaveValue('Alles wiederholen');
  await entries.first().getByRole('button', { name: 'Eintrag entfernen' }).click();
  await expect(entries).toHaveCount(9);
  await entries.first().getByRole('textbox').fill(`Genetik ${RUN}`);
  await page.getByTestId('study-save').click();
  await page.waitForURL(/\/p\/[0-9a-f-]+$/);
  await expect(page.getByText(`Genetik ${RUN}`).first()).toBeVisible();

  // Beim nächsten Mal bekannt: Die Klausur hat schon einen Plan
  await page.goto(`/w/${ws}/tools/study`);
  await expect(page.getByTestId('study-open')).toBeVisible();
  await page.getByTestId('study-title').fill(exam);
  await page.getByTestId('study-date').click();
  await field.fill(`${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`);
  await field.press('Enter');
  await page.getByTestId('study-topic-input').fill('Nur noch Genetik');
  await page.getByTestId('study-topic-input').press('Enter');
  await expect(page.getByText('9 offene Einträge dieser Klausur ersetzen')).toBeVisible();
  // Ohne Ersetzen ist die Zeit an diesen Tagen schon vergeben
  await expect(entries).toHaveCount(10);
  await page.getByTestId('study-replace').uncheck();
  await expect(entries).toHaveCount(1);
});

test('Lernspiele: Quiz, Tippen und Zuordnen', async ({ page }) => {
  const ws = await loginOwner(page);
  const deck = await page.request.post(`/api/workspaces/${ws}/pages`, {
    data: { title: `Spiele ${RUN}`, scope: 'PRIVATE' },
  });
  const { id } = (await deck.json()) as { id: string };
  await page.request.patch(`/api/pages/${id}`, { data: { settings: { deck: true } } });
  const words = { dog: 'Hund', cat: 'Katze', bird: 'Vogel', fish: 'Fisch', horse: 'Pferd' };
  await page.request.post(`/api/pages/${id}/cards`, {
    data: { lines: true, cards: Object.entries(words).map(([front, back]) => ({ front, back })) },
  });
  const answer = async () =>
    words[(await page.getByTestId('play-question').textContent()) as keyof typeof words];

  await page.goto(`/w/${ws}/tools/cards/play?mode=quiz&deck=${id}`);
  await expect(page.getByTestId('play-option')).toHaveCount(4);
  // Erste Frage absichtlich falsch: die Lösung wird gezeigt, weiter geht es von Hand
  const first = await answer();
  await page.getByTestId('play-option').filter({ hasNotText: first }).first().click();
  await expect(page.getByTestId('play-feedback')).toContainText(first);
  await page.getByTestId('play-next').click();
  for (let i = 1; i < 5; i++) {
    const right = await answer();
    await page.getByTestId('play-option').filter({ hasText: right }).click();
    if (i < 4) await expect.poll(answer).not.toBe(right);
  }
  await expect(page.getByTestId('play-summary')).toContainText('4 von 5 richtig');
  await expect(page.getByTestId('play-summary')).toContainText('Neuer Rekord');

  // Nur die Fehler: genau die eine Karte
  await page.getByTestId('play-missed').click();
  await page.getByTestId('play-option').filter({ hasText: first }).click();
  await expect(page.getByTestId('play-summary')).toContainText('1 von 1 richtig');
  await page.getByTestId('play-done').click();
  await expect(page.getByTestId('play-quiz')).toBeVisible();

  await page.goto(`/w/${ws}/tools/cards/play?mode=type&deck=${id}`);
  const typed = await answer();
  await page.getByTestId('play-input').fill(typed.toUpperCase());
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-feedback')).toHaveAttribute('data-ok', 'true');
  await expect.poll(answer).not.toBe(typed);
  await page.getByTestId('play-skip').click();
  await expect(page.getByTestId('play-feedback')).toHaveAttribute('data-ok', 'false');

  await page.goto(`/w/${ws}/tools/cards/play?mode=match&deck=${id}`);
  await expect(page.getByTestId('play-tile')).toHaveCount(10);
  for (let i = 0; i < 5; i++)
    for (const n of [0, 1])
      await page.locator(`[data-testid="play-tile"][data-pair="${i}"]`).nth(n).click();
  await expect(page.getByTestId('play-summary')).toContainText('Sekunden');
});
