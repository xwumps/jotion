import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';

/** Bibliothek: Buch mit Fortschritt und Seite, Link mit Lesemodus und Markierungen */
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
const entry = (p: Page, title: string) =>
  p.locator(`[data-testid="library-item"][data-title="${title}"]`);

test('Buch eintragen, Fortschritt, Bewertung, Jahresziel und Seite daraus', async ({ page }) => {
  const ws = await loginOwner(page);
  const title = `Momo ${RUN}`;
  await page.goto(`/w/${ws}/tools/library`);
  await page.getByTestId('library-manual').click();
  await page.getByTestId('library-new-book').click();
  await page.getByTestId('library-title').fill(title);
  await page.getByTestId('library-author').fill('Michael Ende');
  await page.getByTestId('library-total').fill('300');
  await page.getByTestId('library-save').click();
  const later = page.getByTestId('library-shelf-later');
  await expect(later.getByText(title).first()).toBeVisible();

  await entry(page, title).getByTestId('library-open').click();
  await expect(page.getByTestId('library-item-title')).toHaveText(title);
  await page.getByTestId('library-progress').fill('120');
  await page.getByTestId('library-progress').press('Enter');
  // Mit dem ersten Fortschritt wandert das Buch ins Regal "Gerade dabei"
  await expect(page.getByTestId('library-status-active')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('library-step').click();
  await expect(page.getByTestId('library-progress')).toHaveValue('130');
  await page.getByTestId('library-note').fill('Die grauen Herren stehlen Zeit');
  await page.getByTestId('library-tag-input').fill('Schule');
  await page.getByTestId('library-tag-input').press('Enter');
  await expect(page.getByTestId('library-tag')).toHaveText('Schule');
  await page.getByTestId('library-quote-input').fill('Zeit ist Leben');
  await page.getByTestId('library-quote-save').click();
  await expect(page.getByTestId('library-quote')).toContainText('Zeit ist Leben');

  await page.getByTestId('tool-up').click();
  await expect(
    page.getByTestId('library-shelf-active').getByText('Seite 130 von 300'),
  ).toBeVisible();
  await entry(page, title).getByTestId('library-open').click();
  await page.getByTestId('library-status-done').click();
  await expect(page.getByTestId('library-progress')).toHaveValue('300');
  await page.getByTestId('library-star-5').click();
  await expect(page.getByTestId('library-star-5')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('library-page-make').click();
  await page.waitForURL(/\/p\/[0-9a-f-]+$/);
  await expect(page.locator('.ProseMirror')).toContainText('Die grauen Herren stehlen Zeit');
  await expect(page.locator('.ProseMirror blockquote')).toContainText('Zeit ist Leben');

  await page.goto(`/w/${ws}/tools/library`);
  await expect(page.getByTestId('library-goal')).toContainText(/1 Buch in diesem Jahr/);
  await page.getByTestId('library-goal').click();
  await page.getByTestId('library-goal-input').fill('12');
  await page.getByTestId('library-goal-save').click();
  await expect(page.getByTestId('library-goal')).toContainText('Noch 11 bis zum Ziel von 12');

  await page.getByTestId('library-search').fill('gibt es nicht');
  await expect(entry(page, title)).toHaveCount(0);
  await page.getByTestId('library-search').fill('ende schule');
  await expect(entry(page, title)).toBeVisible();
});

test.describe('Links', () => {
  // Im Docker-Stack erreicht der Server die Testseite auf diesem Rechner nicht
  test.skip(process.env.JOTION_E2E_DOCKER === '1', 'Testseite nur lokal erreichbar');
  let site: Server;
  let base = '';
  const sentence =
    'Moore speichern mehr Kohlenstoff als alle Wälder der Erde zusammen, obwohl sie nur drei Prozent der Fläche bedecken.';

  test.beforeAll(async () => {
    site = createServer((_, res) =>
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<html><head>
        <title>Warum Moore wichtig sind ${RUN}</title><meta name="author" content="Alex">
        </head><body><nav>Navigation</nav><article><p>${sentence}</p><h2>Nass bleiben</h2>
        <p>Ein <b>nasses</b> Moor wächst einen Millimeter im Jahr.</p>
        ${Array.from({ length: 30 }, (_x, i) => `<p>Absatz ${i + 1}: ${sentence}</p>`).join('')}
        <script>document.title = 'Fremd'</script></article></body></html>`),
    );
    await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });
  test.afterAll(() => new Promise((r) => site.close(r)));

  test('Link speichern, im Lesemodus lesen und markieren', async ({ page }) => {
    const ws = await loginOwner(page);
    const title = `Warum Moore wichtig sind ${RUN}`;
    await page.goto(`/w/${ws}/tools/library`);
    await page.getByTestId('library-add').fill(`${base}/moore`);
    await page.getByTestId('library-add-save').click();
    await entry(page, title).getByTestId('library-open').click();
    const text = page.getByTestId('library-text');
    await expect(text).toContainText('Ein nasses Moor wächst');
    await expect(text).not.toContainText('Navigation');

    // Auswahl wie mit der Maus: "nasses Moor", über den fetten Text hinweg
    await text.evaluate((root) => {
      const block = root.querySelectorAll('[data-block]')[2]!;
      const range = document.createRange();
      range.setStart(block.querySelector('strong')!.firstChild!, 0);
      range.setEnd(block.lastChild!, 5);
      const sel = document.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await page.getByTestId('library-mark-button').click();
    await expect(page.getByTestId('library-quote')).toHaveText('nasses Moor');
    await expect(page.getByTestId('library-mark').first()).toHaveText('nasses');

    // Gelesenes wird gemerkt, die Markierung ist nach dem Neuladen noch da
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().includes('/api/library/'),
    );
    await text.hover();
    await page.mouse.wheel(0, 900);
    await saved;
    await page.reload();
    await expect(page.getByTestId('library-mark').first()).toBeVisible();
    await expect(page.getByTestId('library-status-active')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('library-finish').click();
    await expect(page.getByTestId('library-status-done')).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId('tool-up').click();
    await page.getByTestId('library-tab-highlights').click();
    await expect(page.getByTestId('library-highlights')).toContainText('nasses Moor');
  });

  test('Geteilter Link landet über die Schnellerfassung in der Bibliothek', async ({ page }) => {
    const ws = await loginOwner(page);
    await page.goto(`/go/capture?title=Teilen&text=${encodeURIComponent(`${base}/geteilt`)}`);
    await page.getByTestId('capture-library').click();
    await expect(page.getByText('Liegt jetzt in der Bibliothek')).toBeVisible();
    await expect(page.getByTestId('quick-capture')).toHaveCount(0);
    await page.goto(`/w/${ws}/tools/library`);
    await expect(entry(page, `Warum Moore wichtig sind ${RUN}`).first()).toBeVisible();
  });
});
