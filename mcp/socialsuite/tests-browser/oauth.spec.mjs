import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a real browser completes the consent form with strict CSRF checks and S256 PKCE', async ({ page }) => {
  const upstream = createServer(async (req, res) => {
    for await (const _ of req) { /* Drain synthetic request. */ }
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer ss_read_browser_fixture') { res.writeHead(401).end('{"error":"Invalid key"}'); return; }
    res.end('{"result":{"permission":"read"}}');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  process.env.SOCIALSUITE_AGENT_API_URL = `http://127.0.0.1:${upstream.address().port}`;
  const { createRemoteApp } = await import('../dist/remote.js');
  const { SocialSuiteOAuth } = await import('../dist/oauth.js');
  const { AuthStore } = await import('../dist/auth-store.js');
  const directory = await mkdtemp(join(tmpdir(), 'ss-mcp-browser-'));
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const callbackServer = createServer((_req, res) => res.end('Browser consent completed.'));
  await new Promise(resolve => callbackServer.listen(0, '127.0.0.1', resolve));
  const redirectUri = `http://127.0.0.1:${callbackServer.address().port}/callback`;
  const app = createRemoteApp({ publicUrl: base, oauth: new SocialSuiteOAuth(new AuthStore(directory, randomBytes(32).toString('hex')), new URL(base)), rateLimiter: (_req, _res, next) => next() });
  server.on('request', app);
  try {
    const registration = await fetch(base + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Browser regression fixture', redirect_uris: [redirectUri], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
    expect(registration.status).toBe(201);
    const client = await registration.json();
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({ client_id: client.client_id, response_type: 'code', redirect_uri: redirectUri, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 'browser-regression-state', resource: base + '/mcp', scope: 'mcp' });
    await page.goto(base + '/authorize?' + query);
    await page.getByLabel('Agent API key').fill('ss_read_browser_fixture');
    await page.getByRole('button', { name: 'Connect this workspace' }).click();
    await expect(page).toHaveURL(new RegExp('/callback\\?'));
    const callback = new URL(page.url());
    expect(callback.searchParams.get('state')).toBe('browser-regression-state');
    expect(callback.origin).not.toBe(base);
    const exchange = await fetch(base + '/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: client.client_id, code: callback.searchParams.get('code'), code_verifier: verifier, redirect_uri: redirectUri, resource: base + '/mcp' }) });
    expect(exchange.status).toBe(200);
    expect((await exchange.json()).access_token).toMatch(/^ssm_at_/);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
    await new Promise(resolve => callbackServer.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
