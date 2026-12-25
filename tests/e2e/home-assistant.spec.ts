import { expect, test, type Page } from '@playwright/test';
import { FakeHomeAssistant } from '../../packages/integrations/src/testing/fake-home-assistant';

/**
 * Zuhause: Home Assistant verbinden, Geräte auswählen, bedienen und ordnen, Karte auf der
 * Startseite und Szene zum Fokus-Timer. Das Home Assistant ist eine Attrappe auf 127.0.0.1; die
 * API muss mit JOTION_SSRF_ALLOWLIST=127.0.0.1 laufen (macht scripts/local-ci.sh).
 */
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

const tile = (p: Page, id: string) => p.locator(`[data-testid="smart-tile"][data-id="${id}"]`);

test('Adresse ohne Freigabe: Jotion erklärt, was einzutragen ist', async ({ page }) => {
  const ws = await loginOwner(page);
  await page.goto(`/w/${ws}/tools/smarthome`);
  await page.getByTestId('smart-url').fill('http://10.20.30.40:8123/lovelace/0');
  await page.getByTestId('smart-token').fill('ein-ausgedachtes-token');
  await page.getByTestId('smart-connect-submit').click();
  await expect(page.getByTestId('smart-allowlist')).toContainText(
    'JOTION_SSRF_ALLOWLIST=10.20.30.40',
  );
});

test('Verbinden, bedienen, ordnen, Karte und Fokus-Timer', async ({ page }) => {
  test.skip(
    process.env.JOTION_E2E_DOCKER === '1',
    'die Attrappe läuft neben der API, im Docker-Stack ist sie nicht erreichbar',
  );
  test.setTimeout(120_000);
  const ha = new FakeHomeAssistant();
  ha.seed(RUN);
  await ha.start();
  try {
    const ws = await loginOwner(page);
    await page.goto(`/w/${ws}/tools/smarthome`);
    await page.getByTestId('smart-url').fill(ha.url);
    await page.getByTestId('smart-token').fill('falsches-token');
    await page.getByTestId('smart-connect-submit').click();
    await expect(page.getByRole('alert').filter({ hasText: 'abgelehnt' })).toBeVisible();
    await page.getByTestId('smart-token').fill(ha.token);
    await page.getByTestId('smart-connect-submit').click();

    // Auswählen: Suche nach Raum, dann alles
    await page.getByTestId('smart-pick').click();
    await page.getByTestId('smart-search').fill('wohnzimmer');
    await expect(page.getByTestId('smart-option')).toHaveCount(4);
    await page.getByTestId('smart-search').fill('');
    const ids = [
      'weather.zuhause',
      'person.alex',
      'light.schreibtisch',
      'light.decke',
      'scene.lernen',
      'script.feierabend',
      'sensor.temperatur',
      'switch.drucker',
      'cover.rollladen',
      'climate.heizung',
      'media_player.radio',
      'binary_sensor.fenster',
      'lock.haustuer',
    ];
    for (const id of ids)
      await page.locator(`[data-testid="smart-option"][data-id="${id}"]`).click();
    await page.getByTestId('smart-pick-save').click();
    await expect(page.getByTestId('smart-tile')).toHaveCount(ids.length);
    await expect(page.getByTestId('smart-lights')).toContainText('1 Licht an');
    await expect(tile(page, 'sensor.temperatur')).toContainText('21,4 °C');

    // Schalten und regeln
    await tile(page, 'light.decke').getByTestId('smart-toggle').click();
    await expect(page.getByTestId('smart-lights')).toContainText('2 Lichter an');
    await expect.poll(() => ha.get('light.decke').state).toBe('on');
    await tile(page, 'light.schreibtisch').getByTestId('smart-slider').fill('80');
    await expect(tile(page, 'light.schreibtisch').getByTestId('smart-state')).toHaveText('80 %');
    await expect.poll(() => ha.get('light.schreibtisch').attributes.brightness).toBe(204);
    await tile(page, 'climate.heizung').getByTestId('smart-warmer').click();
    await expect(tile(page, 'climate.heizung').getByTestId('smart-target')).toHaveText('21,5 °C');
    await expect.poll(() => ha.get('climate.heizung').attributes.temperature).toBe(21.5);
    await expect(tile(page, 'lock.haustuer').getByRole('button')).toHaveCount(0);

    // Fehler: Die Kachel springt zurück
    ha.failServices = true;
    await tile(page, 'switch.drucker').getByTestId('smart-toggle').click();
    await expect(page.getByText('Das hat nicht geklappt')).toBeVisible();
    await expect(tile(page, 'switch.drucker')).toHaveAttribute('data-on', 'false');
    ha.failServices = false;

    // Ordnen und Favorit
    await page.getByTestId('smart-edit').click();
    await tile(page, 'light.schreibtisch').getByTestId('smart-forward').click();
    await tile(page, 'light.decke').getByTestId('smart-favorite').click();
    await page.getByTestId('smart-edit').click();
    const room = page.getByTestId('smart-room').filter({ hasText: 'Büro' });
    await expect(room.getByTestId('smart-tile').first()).toHaveAttribute('data-id', 'light.decke');

    // Fokus-Timer: Szene beim Start, Skript beim Abbruch; Weiter nach Pause löst nichts aus
    await page.getByTestId('smart-focus-start').selectOption('scene.lernen');
    await page.getByTestId('smart-focus-end').selectOption('script.feierabend');
    await page.reload();
    await expect(page.getByTestId('smart-focus-start')).toHaveValue('scene.lernen');
    await expect(page.getByTestId('smart-focus-end')).toHaveValue('script.feierabend');
    await page.goto(`/w/${ws}/tools/focus`);
    await expect(page.getByTestId('smart-focus')).toBeVisible();
    ha.services = [];
    const called = () => ha.services.map(([name]) => name);
    const toggle = page.getByTestId('focus-toggle');
    await toggle.click();
    await expect.poll(called).toEqual(['scene.turn_on']);
    await expect(toggle).toHaveText('Anhalten');
    await page.waitForTimeout(1100);
    await toggle.click();
    await toggle.click();
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await expect.poll(called).toEqual(['scene.turn_on', 'script.turn_on']);

    // Startseite zeigt die Favoriten von selbst
    await page.goto(`/w/${ws}`);
    await expect(page.getByTestId('home-smart').getByTestId('smart-tile')).toHaveCount(1);

    // Karte im Dashboard zeigt nur Favoriten
    await page.getByTestId('edit-dashboard').click();
    await page.getByTestId('add-widget').click();
    await page.locator('[data-testid="add-widget-type"][data-type="smarthome"]').click();
    await page.getByTestId('edit-dashboard').click();
    const card = page.locator('[data-testid="widget"][data-type="smarthome"]');
    await expect(card.getByTestId('smart-tile')).toHaveCount(1);
    await card.getByTestId('smart-toggle').click();
    await expect.poll(() => ha.get('light.decke').state).toBe('off');

    // Handy: nichts ragt über den Rand
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/w/${ws}/tools/smarthome`);
    await expect(page.getByTestId('smart-tile').first()).toBeVisible();
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over).toBeLessThanOrEqual(0);

    // Aufräumen: trennen löscht alles
    page.once('dialog', (d) => void d.accept());
    await page.getByTestId('smart-menu').click();
    await page.getByTestId('smart-disconnect').click();
    await expect(page.getByTestId('smart-connect')).toBeVisible();
  } finally {
    await ha.stop();
  }
});
