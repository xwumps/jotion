import { expect, test, type Page } from '@playwright/test';
import { FakeAi } from '../../packages/integrations/src/testing/fake-ai';

/**
 * KI-Assistent in der Oberfläche gegen eine Attrappe: einrichten, Chat mit Quelle und Vorschlag,
 * Schreibhilfe im Editor mit Rückgängig, Zusammenfassen, Karteikarten und Abfragen.
 * Die API braucht JOTION_SSRF_ALLOWLIST=127.0.0.1 (setzt scripts/local-ci.sh).
 */
test.skip(
  process.env.JOTION_E2E_DOCKER === '1',
  'Der API-Container erreicht die Attrappe auf dem Testrechner nicht',
);
test.describe.configure({ mode: 'serial' });

const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);
const ai = new FakeAi();
let base: string;
let page: Page;
let ws: string;

async function loginOwner(p: Page) {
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
}

/** Seite über die API anlegen (gleiche Sitzung wie der Browser) */
const newPage = (title: string, markdown: string) =>
  page.evaluate(
    async ([w, t, md]) => {
      const post = (path: string, body: unknown) =>
        fetch(`/api${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      const { id } = await (
        await post(`/workspaces/${w}/pages`, { title: t, scope: 'PRIVATE' })
      ).json();
      await post(`/pages/${id}/markdown`, { markdown: md });
      return id as string;
    },
    [ws, title, markdown] as const,
  );

test.beforeAll(async ({ browser }) => {
  base = await ai.start();
  page = await browser.newPage({ locale: 'de-DE' });
  await loginOwner(page);
  ws = page.url().split('/').pop()!;
});
test.afterAll(async () => {
  // Andere Tests erwarten Jotion ohne KI
  await page.evaluate(() => fetch('/api/assistant/provider', { method: 'DELETE' }));
  await page.close();
  await ai.stop();
});

test('ohne Anbieter ist nichts von KI zu sehen, dann einrichten', async () => {
  const id = await newPage(`Ohne KI ${RUN}`, 'Ein Satz.');
  await page.goto(`/w/${ws}/p/${id}`);
  await expect(page.getByTestId('editor')).toContainText('Ein Satz.');
  await page.getByRole('button', { name: 'Seitenoptionen' }).click();
  await expect(page.getByTestId('page-find')).toBeVisible();
  await expect(page.getByTestId('page-ai-summarize')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.goto(`/w/${ws}/tools/assistant`);
  await expect(page.getByTestId('ai-setup')).toBeVisible();
  await page.getByTestId('ai-setup-open').click();
  await expect(page.getByTestId('ai-status')).toContainText('KI ist aus');

  const form = page.getByTestId('ai-provider-own');
  await form.getByTestId('ai-kind-openai').click();
  await form.getByTestId('ai-url').fill(`${base}/v1`);
  await form.getByTestId('ai-key').fill('falsch');
  await form.getByTestId('ai-load-models').click();
  await expect(form.getByRole('alert')).toContainText('lehnt den Schlüssel ab');
  await form.getByTestId('ai-key').fill(ai.key);
  await form.getByTestId('ai-load-models').click();
  await expect(form.getByTestId('ai-models-info')).toContainText('2 Modelle');
  await form.getByTestId('ai-model').fill('test-gross');
  await form.getByTestId('ai-save').click();
  await expect(page.getByTestId('ai-status')).toContainText(new URL(base).host);
  // Der Schlüssel kommt nie zurück
  await page.reload();
  await expect(form.getByTestId('ai-key')).toHaveValue('');
  await expect(form.getByTestId('ai-key')).toHaveAttribute('placeholder', /Gespeichert/);
});

test('Chat: Antwort mit Quelle, Vorschlag bestätigen, neu erzeugen, anhalten', async () => {
  const id = await newPage(`Urlaub ${RUN}`, 'Wir fahren im Mai nach Rom.');
  ai.reply = (r) =>
    r.toolResults.length
      ? {
          text: [
            '## Eure Reise\n\nIhr fahrt im **Mai** nach Rom.\n\n',
            '- Flug buchen\n- Hotel suchen\n\n![x](https://bild.example.com/a.png)',
          ],
        }
      : {
          calls: [
            { name: 'get_page', input: { page_id: id } },
            {
              name: 'create_page',
              input: { title: `Packliste ${RUN}`, markdown: '- [ ] Pass\n- [ ] Sonnencreme' },
            },
          ],
        };
  await page.goto(`/w/${ws}/tools/assistant`);
  await expect(page.getByTestId('ai-welcome')).toBeVisible();
  await expect(page.getByTestId('ai-target')).toContainText(new URL(base).host);
  await page.getByTestId('ai-input').fill('Wohin fahren wir?');
  await page.keyboard.press('Enter');
  const answer = page.getByTestId('ai-answer').last();
  await expect(answer.getByRole('heading', { name: 'Eure Reise' })).toBeVisible();
  await expect(answer.locator('strong')).toHaveText('Mai');
  await expect(answer.locator('img')).toHaveCount(0);
  await expect(answer.getByTestId('ai-source')).toContainText(`Urlaub ${RUN}`);
  await expect(page.getByTestId('ai-question')).toHaveCount(1);
  await expect(page).toHaveURL(/chat=/);

  // Gespeichert wird erst auf Klick
  const action = page.getByTestId('ai-action');
  await expect(action).toContainText('Noch nichts gespeichert');
  await action.getByTestId('ai-action-accept').click();
  await expect(action).toHaveAttribute('data-state', 'done');
  await page.reload();
  await page.getByTestId('ai-action-open').click();
  await expect(page.getByTestId('editor')).toContainText('Sonnencreme');
  await page.goBack();

  ai.reply = () => ({ text: ['Zweite Fassung'] });
  await page.getByTestId('ai-regenerate').click();
  await expect(page.getByTestId('ai-answer-text')).toHaveText('Zweite Fassung');

  ai.reply = () => ({ text: ['Das dauert'], hang: true });
  await page.getByTestId('ai-input').fill('Erzähl eine lange Geschichte');
  await page.getByTestId('ai-send').click();
  await expect(page.getByTestId('ai-answer-text').last()).toHaveText('Das dauert');
  await page.getByTestId('ai-stop').click();
  await expect(page.getByTestId('ai-note')).toHaveText('Angehalten');
  await expect(page.getByTestId('ai-send')).toBeVisible();

  // Fehler sind verständlich, die Frage bleibt stehen
  ai.reply = () => ({ error: { status: 429, body: {} } });
  await page.getByTestId('ai-input').fill('Und jetzt?');
  await page.getByTestId('ai-send').click();
  await expect(page.getByTestId('ai-error')).toContainText('Limit');
  ai.reply = () => ({ text: ['Geht wieder'] });
  await page.getByTestId('ai-retry').click();
  await expect(page.getByTestId('ai-answer-text').last()).toHaveText('Geht wieder');

  page.once('dialog', (d) => void d.accept());
  const row = page.getByTestId('ai-chats').getByTestId('ai-chat').first();
  await row.hover();
  await row.getByTestId('ai-chat-menu').click();
  await page.getByTestId('ai-chat-delete').click();
  await expect(page.getByTestId('ai-welcome')).toBeVisible();
});

test('Editor: Auswahl ersetzen, rückgängig, darunter einfügen, KI schreiben', async () => {
  const id = await newPage(`Entwurf ${RUN}`, 'Das is ein Satz mit feler.\n\nZweiter Absatz.');
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.getByTestId('editor');
  await expect(editor).toContainText('Zweiter Absatz.');
  const paragraphs = editor.locator('> p');
  const selectBoth = async () => {
    await paragraphs.first().click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+End');
  };

  ai.reply = () => ({ text: ['Das ist ein Satz ', 'ohne **Fehler**.'] });
  await paragraphs.first().click({ clickCount: 3 });
  await page.getByTestId('bubble-ai').click();
  const dialog = page.getByTestId('editor-ai');
  await expect(dialog).toContainText('mit feler');
  await dialog.getByTestId('editor-ai-spelling').click();
  await expect(dialog.getByTestId('ai-preview-text')).toHaveText('Das ist ein Satz ohne Fehler.');
  await expect(editor).toContainText('feler');
  await dialog.getByTestId('editor-ai-replace').click();
  await expect(dialog).toHaveCount(0);
  await expect(paragraphs.first()).toHaveText('Das ist ein Satz ohne Fehler.');
  await expect(paragraphs.first().locator('strong')).toHaveText('Fehler');
  await expect(paragraphs.nth(1)).toHaveText('Zweiter Absatz.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(paragraphs.first()).toHaveText('Das is ein Satz mit feler.');

  // Mehrere Blöcke markiert: ersetzen, zurück, dann darunter
  await selectBoth();
  await page.getByTestId('bubble-ai').click();
  ai.reply = () => ({ text: ['Eins.\n\n', 'Zwei.\n\n', '- Drei'] });
  await dialog.getByTestId('editor-ai-improve').click();
  await dialog.getByTestId('editor-ai-replace').click();
  // Nach einer Liste am Ende hält der Editor immer einen leeren Absatz bereit
  await expect(paragraphs).toHaveText(['Eins.', 'Zwei.', '']);
  await expect(editor.locator('li')).toHaveText('Drei');
  // Erst wenn der Dialog zu ist, steht der Fokus wieder im Editor
  await expect(dialog).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(paragraphs.first()).toHaveText('Das is ein Satz mit feler.');
  await expect(editor.locator('li')).toHaveCount(0);

  ai.reply = () => ({ text: ['Two sentences.'] });
  await selectBoth();
  await page.getByTestId('bubble-ai').click();
  await dialog.getByTestId('editor-ai-translate').click();
  await dialog.getByTestId('editor-ai-below').click();
  await expect(editor).toContainText('Two sentences.');
  expect(ai.requests.at(-1)!.lastUser).toContain('Zweiter Absatz.');
  await expect(editor).toContainText('Zweiter Absatz.');

  ai.reply = () => ({ text: ['# Einladung\n\n', 'Kommt alle!'] });
  await editor.locator('> p', { hasText: 'Two sentences.' }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/ki schr');
  await page.keyboard.press('Enter');
  await dialog.getByTestId('editor-ai-instruction').fill('Einladung zum Fest');
  await page.keyboard.press('Enter');
  await dialog.getByTestId('editor-ai-below').click();
  await expect(editor.getByRole('heading', { name: 'Einladung' })).toBeVisible();
  await expect(editor).toContainText('Kommt alle!');
  await expect(editor).not.toContainText('/ki');
});

test('Seite: zusammenfassen, Karteikarten, abfragen', async () => {
  const id = await newPage(`Zellen ${RUN}`, 'Mitochondrien erzeugen Energie.');
  await page.goto(`/w/${ws}/p/${id}`);
  const editor = page.getByTestId('editor');
  await expect(editor).toContainText('Mitochondrien');
  const menu = async (item: string) => {
    await page.getByRole('button', { name: 'Seitenoptionen' }).click();
    await page.getByTestId(`page-ai-${item}`).click();
  };

  ai.reply = () => ({ text: ['Kurz gesagt: Energie.'] });
  await menu('summarize');
  await page.getByTestId('page-ai-insert').click();
  await expect(editor.locator('> *').first()).toContainText('Kurz gesagt: Energie.');

  ai.reply = () => ({
    text: ['Was erzeugt Energie? :: Mitochondrien; ATP\n', 'Was ist DNA? :: Erbgut\n', 'x :: y'],
  });
  await menu('makeCards');
  const cards = page.getByTestId('page-ai-cards').getByRole('listitem');
  await expect(cards).toHaveCount(3);
  await cards.last().getByTestId('page-ai-card-remove').click();
  await page.getByTestId('page-ai-cards-here').click();
  await expect(editor).toContainText('Was erzeugt Energie? :: Mitochondrien; ATP');
  await expect(page.getByTestId('page-learn')).toBeVisible();

  ai.reply = () => ({ text: ['Was erzeugen Mitochondrien?'] });
  await menu('quiz');
  await expect(page.getByTestId('ai-source')).toContainText(`Zellen ${RUN}`);
  const before = ai.requests.length;
  await page.getByTestId('ai-quiz-start').click();
  await expect(page.getByTestId('ai-answer-text')).toHaveText('Was erzeugen Mitochondrien?');
  expect(ai.requests).toHaveLength(before + 1);
  expect(JSON.stringify(ai.requests.at(-1)!.body.messages)).toContain('erzeugen Energie');
});
