import { createHash, randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { validRedirectUri } from '../src/oauth/oauth.service';
import { addMember, Client, createTestApp, PUBLIC_URL, resetState, setupOwner } from './helpers';

/** OAuth 2.1 für KI-Programme: Registrierung, Zustimmung, PKCE, Rotation, Widerruf, Grenzen. */
let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
let ws: string;

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  await db.$executeRawUnsafe('TRUNCATE oauth_clients CASCADE');
  ({ client: owner, workspaceId: ws } = await setupOwner(app));
});

const REDIRECT = 'https://ki.example.com/callback?x=1';
const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');
const anon = () => new Client(app);

const register = async (body: object = {}) =>
  anon().post('/api/oauth/register', {
    client_name: 'KI Beispiel',
    redirect_uris: [REDIRECT],
    token_endpoint_auth_method: 'none',
    ...body,
  });
const request = (clientId: string, extra: object = {}) => ({
  response_type: 'code',
  client_id: clientId,
  redirect_uri: REDIRECT,
  code_challenge: challenge,
  code_challenge_method: 'S256',
  state: 'abc/123',
  resource: `${PUBLIC_URL}/api/mcp`,
  ...extra,
});
const form = async (path: string, fields: Record<string, string>) =>
  anon().request('POST', path, new URLSearchParams(fields).toString(), {
    'content-type': 'application/x-www-form-urlencoded',
  });
async function getCode(clientId: string, scope: 'read' | 'write' = 'write', c = owner) {
  const r = await c.post('/api/oauth/authorize', {
    request: request(clientId),
    allow: true,
    scope,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return new URL(r.body.redirectTo);
}
const exchange = (clientId: string, code: string, extra: object = {}) =>
  form('/api/oauth/token', {
    grant_type: 'authorization_code',
    client_id: clientId,
    redirect_uri: REDIRECT,
    code,
    code_verifier: verifier,
    ...extra,
  });
const refresh = (clientId: string, token: string) =>
  form('/api/oauth/token', {
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: token,
  });
const ping = async (token: string) =>
  (
    await anon().post(
      '/api/mcp',
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' },
    )
  ).status;
async function connect(scope: 'read' | 'write' = 'write') {
  const clientId = (await register()).body.client_id as string;
  const code = (await getCode(clientId, scope)).searchParams.get('code')!;
  const tokens = (await exchange(clientId, code)).body;
  return { clientId, code, tokens };
}

describe('OAuth: Metadaten und Registrierung', () => {
  it('Wegweiser vom 401 bis zu den Endpunkten', async () => {
    const r = await anon().post('/api/mcp', {});
    expect(r.status).toBe(401);
    const url = /resource_metadata="([^"]+)"/.exec(String(r.headers['www-authenticate']))![1]!;
    expect(url).toBe(`${PUBLIC_URL}/.well-known/oauth-protected-resource/api/mcp`);
    const resource = await anon().get(new URL(url).pathname);
    expect(resource.body).toMatchObject({
      resource: `${PUBLIC_URL}/api/mcp`,
      authorization_servers: [PUBLIC_URL],
    });
    expect((await anon().get('/.well-known/oauth-protected-resource')).body).toEqual(resource.body);
    expect((await anon().get('/.well-known/oauth-authorization-server')).body).toMatchObject({
      issuer: PUBLIC_URL,
      authorization_endpoint: `${PUBLIC_URL}/oauth/authorize`,
      token_endpoint: `${PUBLIC_URL}/api/oauth/token`,
      code_challenge_methods_supported: ['S256'],
    });
  });

  it('nur https oder localhost, Name bereinigt, begrenzt', async () => {
    for (const ok of ['https://a.example.com/x', 'http://localhost:3118/cb', 'http://127.0.0.1/cb'])
      expect(validRedirectUri(ok), ok).toBe(true);
    for (const bad of [
      'http://a.example.com/x',
      'http://localhost.example.com/',
      'javascript:alert(1)',
      'data:text/html,x',
      'cursor://x',
      'https://a.example.com/#x',
      'https://nutzer:wort@a.example.com/',
      '/pfad',
    ]) {
      expect(validRedirectUri(bad), bad).toBe(false);
      const r = await register({ redirect_uris: [REDIRECT, bad] });
      expect(r.status).toBe(400);
      expect(r.body.error).toBe('invalid_redirect_uri');
    }
    const r = await register({ client_name: 'Gut\u202e\n\tKI' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ client_name: 'Gut KI', token_endpoint_auth_method: 'none' });
    expect(r.body.client_secret).toBeUndefined();
    expect((await register({ redirect_uris: [] })).status).toBe(400);
    const more = await Promise.all(Array.from({ length: 15 }, () => register()));
    expect(more.some((x) => x.status === 429)).toBe(true);
  });
});

describe('OAuth: Zustimmung', () => {
  it('nur angemeldet, zeigt Name und Ziel, leitet bei Fehlern nicht weiter', async () => {
    const id = (await register()).body.client_id as string;
    const q = (extra: object = {}) =>
      `/api/oauth/authorize?${new URLSearchParams(request(id, extra) as Record<string, string>)}`;
    expect((await anon().get(q())).status).toBe(401);
    expect((await owner.get(q())).body).toEqual({
      clientName: 'KI Beispiel',
      redirectHost: 'ki.example.com',
      local: false,
      readOnly: false,
    });
    expect((await owner.get(q({ scope: 'read' }))).body.readOnly).toBe(true);
    for (const bad of [
      { redirect_uri: 'https://ki.example.com/callback' },
      { redirect_uri: `${REDIRECT}&y=2` },
      { redirect_uri: 'https://boese.example.com/' },
      { response_type: 'token' },
      { code_challenge_method: 'plain' },
      { code_challenge: '' },
      { resource: 'https://andere.example.com/api/mcp' },
      { client_id: '00000000-0000-4000-8000-000000000000' },
    ]) {
      expect((await owner.get(q(bad))).status, JSON.stringify(bad)).toBeGreaterThanOrEqual(400);
      const r = await owner.post('/api/oauth/authorize', {
        request: request(id, bad),
        allow: true,
      });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(r.body.redirectTo).toBeUndefined();
    }
    // CSRF: fremder Ursprung, und ein API-Token darf keine Zugänge erteilen
    const body = { request: request(id), allow: true, scope: 'write' };
    const foreign = { origin: 'https://boese.example.com' };
    expect((await owner.post('/api/oauth/authorize', body, foreign)).status).toBe(403);
    const pat = (await owner.post('/api/me/tokens', { name: 'x', scope: 'write' })).body.token;
    const viaToken = await anon().post('/api/oauth/authorize', body, {
      authorization: `Bearer ${pat}`,
    });
    expect(viaToken.status).toBe(403);

    const denied = await owner.post('/api/oauth/authorize', { request: request(id), allow: false });
    const to = new URL(denied.body.redirectTo);
    expect(to.searchParams.get('error')).toBe('access_denied');
    expect(to.searchParams.get('code')).toBeNull();
    expect(to.searchParams.get('state')).toBe('abc/123');
  });
});

describe('OAuth: Tokens', () => {
  it('ganzer Ablauf: Code, Token nur für MCP, Umfang, Liste, Widerruf', async () => {
    const id = (await register()).body.client_id as string;
    const to = await getCode(id, 'read');
    expect(to.origin + to.pathname).toBe('https://ki.example.com/callback');
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      x: '1',
      state: 'abc/123',
      iss: PUBLIC_URL,
    });
    const r = await exchange(id, to.searchParams.get('code')!);
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'read' });
    const auth = { authorization: `Bearer ${r.body.access_token}` };
    expect(await ping(r.body.access_token)).toBe(200);
    // Audience: nirgends sonst gültig
    expect((await anon().get('/api/auth/me', auth)).status).toBe(403);
    expect((await anon().get(`/api/workspaces/${ws}/sidebar`, auth)).status).toBe(403);
    // Nur Hashes in der Datenbank
    const row = await db.apiToken.findFirstOrThrow({ where: { clientId: id } });
    expect(JSON.stringify(row)).not.toContain(r.body.access_token.slice(4));
    expect(JSON.stringify(row)).not.toContain(r.body.refresh_token.slice(4));
    // Lesend gewählt: keine schreibenden Werkzeuge
    const tools = await anon().post(
      '/api/mcp',
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      { ...auth, accept: 'application/json, text/event-stream' },
    );
    expect(JSON.stringify(tools.body)).toContain('recall');
    expect(JSON.stringify(tools.body)).not.toContain('create_page');

    const list = (await owner.get('/api/me/tokens')).body;
    expect(list).toEqual([
      expect.objectContaining({ name: 'KI Beispiel', app: 'ki.example.com', scope: 'read' }),
    ]);
    expect((await owner.del(`/api/me/tokens/${list[0].id}`)).status).toBe(204);
    expect(await ping(r.body.access_token)).toBe(401);
    expect((await refresh(id, r.body.refresh_token)).body.error).toBe('invalid_grant');
  });

  it('Code gilt einmal, nur mit passendem Verifier, Client und Ziel', async () => {
    const id = (await register()).body.client_id as string;
    const other = (await register()).body.client_id as string;
    const fresh = async () => (await getCode(id)).searchParams.get('code')!;
    for (const extra of [
      { code_verifier: randomBytes(32).toString('base64url') },
      { redirect_uri: 'https://ki.example.com/callback' },
      { client_id: other },
      { resource: 'https://andere.example.com/' },
      { code_verifier: '' },
    ]) {
      const r = await exchange(id, await fresh(), extra);
      expect(r.status, JSON.stringify(extra)).toBe(400);
      expect(r.body.access_token).toBeUndefined();
    }
    // Gleichzeitig eingelöst: höchstens einer bekommt etwas, danach ist der Zugang beendet
    const code = await fresh();
    const both = await Promise.all([exchange(id, code), exchange(id, code)]);
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    await exchange(id, code);
    expect(await ping(both.find((r) => r.status === 200)!.body.access_token)).toBe(401);
    expect(await db.apiToken.count()).toBe(0);
    expect((await form('/api/oauth/token', { grant_type: 'password' })).body.error).toBe(
      'unsupported_grant_type',
    );
  });

  it('Refresh wechselt, ein altes Token beendet den ganzen Zugang', async () => {
    const { clientId, tokens } = await connect();
    const second = (await refresh(clientId, tokens.refresh_token)).body;
    expect(second.scope).toBe('read write');
    expect(await ping(tokens.access_token)).toBe(401);
    expect(await ping(second.access_token)).toBe(200);
    const third = (await refresh(clientId, second.refresh_token)).body;
    const foreign = (await register()).body.client_id as string;
    expect((await refresh(foreign, third.refresh_token)).status).toBe(400);
    expect(await ping(third.access_token)).toBe(200);
    expect((await refresh(clientId, tokens.refresh_token)).status).toBe(400);
    expect(await ping(third.access_token)).toBe(401);
    expect((await refresh(clientId, third.refresh_token)).status).toBe(400);
  });

  it('gleichzeitige Erneuerung trennt nicht, ein späterer zweiter Versuch schon', async () => {
    const { clientId, tokens } = await connect();
    const both = await Promise.all([1, 2, 3].map(() => refresh(clientId, tokens.refresh_token)));
    const won = both.filter((r) => r.status === 200);
    expect(won).toHaveLength(1);
    expect(await ping(won[0]!.body.access_token)).toBe(200);
    // Eine Minute später
    await db.$executeRaw`UPDATE api_tokens SET refresh_expires_at = refresh_expires_at - interval '1 minute'`;
    expect((await refresh(clientId, tokens.refresh_token)).status).toBe(400);
    expect(await ping(won[0]!.body.access_token)).toBe(401);
  });

  it('abgelaufen, widerrufen durch das Programm, Konto gesperrt', async () => {
    const a = await connect();
    await db.apiToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await ping(a.tokens.access_token)).toBe(401);
    const b = (await refresh(a.clientId, a.tokens.refresh_token)).body;
    expect(await ping(b.access_token)).toBe(200);
    expect((await form('/api/oauth/revoke', { token: b.refresh_token })).status).toBe(200);
    expect(await ping(b.access_token)).toBe(401);
    expect((await form('/api/oauth/revoke', { token: 'gibt-es-nicht' })).status).toBe(200);
    // Mit revoke lassen sich keine selbst angelegten Tokens löschen
    const pat = (await owner.post('/api/me/tokens', { name: 'x', scope: 'read' })).body.token;
    await form('/api/oauth/revoke', { token: pat });
    expect(await ping(pat)).toBe(200);

    const { client: member, userId } = await addMember(app, owner, ws, 'alex@example.com');
    const code = (await getCode(a.clientId, 'read', member)).searchParams.get('code')!;
    const t = (await exchange(a.clientId, code)).body;
    await db.user.update({ where: { id: userId }, data: { disabledAt: new Date() } });
    expect(await ping(t.access_token)).toBe(401);
    expect((await refresh(a.clientId, t.refresh_token)).status).toBe(400);
  });
});

describe('OAuth abgeschaltet', () => {
  it('keine Metadaten, keine Endpunkte, erteilte Zugänge gelten nicht, API-Tokens schon', async () => {
    const { clientId, tokens } = await connect();
    const pat = (await owner.post('/api/me/tokens', { name: 'x', scope: 'read' })).body.token;
    process.env.JOTION_MCP_OAUTH = 'false';
    const off = await createTestApp();
    const main = app;
    app = off.app;
    try {
      const r = await anon().post('/api/mcp', {});
      expect(r.headers['www-authenticate']).toBe('Bearer realm="Jotion"');
      expect((await anon().get('/.well-known/oauth-authorization-server')).status).toBe(404);
      expect((await register()).status).toBe(404);
      expect((await refresh(clientId, tokens.refresh_token)).status).toBe(404);
      expect(await ping(tokens.access_token)).toBe(401);
      expect(await ping(pat)).toBe(200);
    } finally {
      app = main;
      delete process.env.JOTION_MCP_OAUTH;
      await off.app.close();
    }
  });
});
