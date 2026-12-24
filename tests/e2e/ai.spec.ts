import { expect, test, type Page } from '@playwright/test';

/** KI-Gedächtnis: Zugang anlegen, ein KI-Programm schreibt mit, das Ergebnis ist sofort sichtbar */
const OWNER = {
  name: 'Alex Beispiel',
  email: 'alex@example.com',
  password: 'ein-sicheres-passwort',
};
const RUN = Date.now().toString(36);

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

test('KI-Gedächtnis: verbinden, merken, live auf der Seite sehen, widerrufen', async ({
  page,
  playwright,
}) => {
  await loginOwner(page);
  await page.goto(`${page.url()}/tools`);
  await page.getByTestId('tool-card-ai').click();
  await expect(page.getByTestId('ai-url')).toHaveText(/\/api\/mcp$/);
  await expect(page.getByTestId('ai-setup')).toContainText('claude mcp add --transport http');

  // Je Programm die passende Einrichtung, das Token steht nach dem Anlegen darin
  await page.getByTestId('ai-app-other').click();
  await expect(page.getByTestId('ai-setup')).toContainText('mcpServers');
  await page.getByTestId('ai-create').click();
  await expect(page.getByTestId('ai-created')).toBeVisible();
  const config = JSON.parse((await page.getByTestId('ai-setup').textContent())!) as {
    mcpServers: { jotion: { url: string; headers: Record<string, string> } };
  };
  const server = config.mcpServers.jotion;
  const program = await playwright.request.newContext({
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: { ...server.headers, accept: 'application/json, text/event-stream' },
  });
  const call = async (name: string, args: object) => {
    const res = await program.post(server.url, {
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    });
    expect(res.status()).toBe(200);
    return res.text();
  };
  const topic = `Vorlieben ${RUN}`;
  expect(await call('remember', { text: 'Alex trinkt lieber Tee', topic })).toContain('remembered');

  await page.reload();
  const entry = page.getByTestId('ai-topic').filter({ hasText: topic });
  await expect(entry).toContainText('1 Eintrag');
  await entry.click();
  const editor = page.locator('.ProseMirror').first();
  await expect(editor).toContainText('Alex trinkt lieber Tee');
  // Die Seite ist offen, der neue Eintrag erscheint ohne Neuladen
  await call('remember', { text: 'Alex steht früh auf', topic });
  await expect(editor).toContainText('Alex steht früh auf');

  // Widerrufen trennt das Programm
  await page.goBack();
  const tokens = page.getByTestId('api-token');
  await expect(tokens.filter({ hasText: 'KI (MCP)' }).first()).toContainText('zuletzt benutzt');
  await tokens.filter({ hasText: 'KI (MCP)' }).first().getByTestId('api-token-revoke').click();
  await expect(async () => {
    const res = await program.post(server.url, {
      data: { jsonrpc: '2.0', id: 1, method: 'ping' },
    });
    expect(res.status()).toBe(401);
  }).toPass();
  await program.dispose();
});
