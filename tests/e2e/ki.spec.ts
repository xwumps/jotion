import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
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

test('Anmeldung über OAuth: Zustimmungsseite, Token für MCP, Widerruf', async ({
  page,
  browser,
  request,
}) => {
  await loginOwner(page);
  const home = page.url();
  // Das Programm wartet auf dem eigenen Computer auf den Rücksprung
  const callback = createServer((_, res) => res.end('ok'));
  await new Promise<void>((r) => callback.listen(0, '127.0.0.1', r));
  const redirect = `http://127.0.0.1:${(callback.address() as AddressInfo).port}/cb`;
  try {
    const meta = await (await request.get('/.well-known/oauth-authorization-server')).json();
    expect(meta.code_challenge_methods_supported).toEqual(['S256']);
    const name = `KI ${RUN}`;
    const reg = await request.post('/api/oauth/register', {
      data: { client_name: name, redirect_uris: [redirect] },
    });
    const { client_id } = await reg.json();
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({
      response_type: 'code',
      client_id,
      redirect_uri: redirect,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      state: 's1',
    });

    // Ohne Anmeldung zuerst zum Login, danach zurück zur Zustimmung
    const guest = await browser.newContext({ ignoreHTTPSErrors: true });
    const fresh = await guest.newPage();
    await fresh.goto(new URL(`/oauth/authorize?${query}`, home).href);
    await fresh.waitForURL(/\/login\?next=/);
    await fresh.getByLabel('E-Mail').fill(OWNER.email);
    await fresh.getByLabel('Passwort').fill(OWNER.password);
    await fresh.getByRole('button', { name: 'Anmelden' }).click();
    await expect(fresh.getByTestId('oauth-client')).toContainText(name);
    await guest.close();

    // Falsches Ziel: Hinweis statt Weiterleitung
    const wrong = new URLSearchParams(query);
    wrong.set('redirect_uri', 'https://boese.example.com/');
    await page.goto(`/oauth/authorize?${wrong}`);
    await expect(page.getByTestId('oauth-error')).toBeVisible();

    await page.goto(`/oauth/authorize?${query}`);
    await expect(page.getByTestId('oauth-host')).toHaveText(new URL(redirect).host);
    await page.getByTestId('oauth-scope-read').check();
    await page.getByTestId('oauth-allow').click();
    await page.waitForURL(/127\.0\.0\.1:\d+\/cb/);
    const back = new URL(page.url());
    expect(back.searchParams.get('state')).toBe('s1');
    const tokens = await (
      await request.post('/api/oauth/token', {
        form: {
          grant_type: 'authorization_code',
          client_id,
          redirect_uri: redirect,
          code: back.searchParams.get('code')!,
          code_verifier: verifier,
        },
      })
    ).json();
    expect(tokens.scope).toBe('read');
    const ping = async () =>
      (
        await request.post('/api/mcp', {
          headers: {
            authorization: `Bearer ${tokens.access_token}`,
            accept: 'application/json, text/event-stream',
          },
          data: { jsonrpc: '2.0', id: 1, method: 'ping' },
        })
      ).status();
    expect(await ping()).toBe(200);

    await page.goto(`${home}/tools/ai`);
    await page.getByTestId('ai-app-web').click();
    const token = page.getByTestId('api-token').filter({ hasText: name });
    await expect(token).toContainText('127.0.0.1');
    await token.getByTestId('api-token-revoke').click();
    await expect(token).toHaveCount(0);
    expect(await ping()).toBe(401);
  } finally {
    callback.close();
  }
});
