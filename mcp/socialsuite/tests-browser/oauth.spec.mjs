import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('real browser completes PKCE and callback-free cloud device sign-in across server instances', async ({ page }) => {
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
  const encryptionKey = randomBytes(32).toString('hex');
  const providers = [0, 1].map(() => new SocialSuiteOAuth(new AuthStore(directory, encryptionKey), new URL(base)));
  const apps = providers.map(oauth => createRemoteApp({ publicUrl: base, oauth, rateLimiter: (_req, _res, next) => next() }));
  server.on('request', (req, res) => apps[req.headers['x-instance'] === 'agent' ? 1 : 0](req, res));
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
    // The cloud flow has no callback listener. The browser and polling agent
    // use different provider/store instances with shared encrypted storage.
    await new Promise(resolve => callbackServer.close(resolve));
    const grant = 'urn:ietf:params:oauth:grant-type:device_code';
    const deviceRegistration = await fetch(base + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Headless agent', token_endpoint_auth_method: 'none', grant_types: [grant, 'refresh_token'], response_types: [] }) });
    expect(deviceRegistration.status).toBe(201);
    const deviceClient = await deviceRegistration.json();
    const start = await fetch(base + '/device_authorization', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: deviceClient.client_id, scope: 'mcp', resource: base + '/mcp' }) });
    expect(start.status).toBe(200);
    const device = await start.json();
    const controller = new AbortController();
    const automaticLogin = (async () => {
      for (let i = 0; i < 5; i++) {
        const response = await fetch(base + '/token', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-instance': 'agent' }, body: new URLSearchParams({ client_id: deviceClient.client_id, grant_type: grant, device_code: device.device_code, resource: base + '/mcp' }) });
        const reply = await response.json();
        if (reply.access_token) return reply;
        expect(reply.error).toBe('authorization_pending');
        await new Promise(resolve => setTimeout(resolve, device.interval * 1000 + 100));
      }
      throw new Error('Agent did not complete automatically');
    })();
    try {
      await page.goto(device.verification_uri_complete);
      await expect(page.getByText(device.user_code, { exact: true })).toBeVisible();
      await page.getByLabel('Agent API key').fill('ss_read_browser_fixture');
      await page.getByRole('button', { name: 'Connect this workspace' }).click();
      await expect(page.getByRole('heading', { name: 'SocialSuite approved' })).toBeVisible();
      expect(page.url()).toBe(base + '/device/approve');
      const tokens = await automaticLogin;
      expect(tokens.access_token).toMatch(/^ssm_at_/);
      expect((await providers[1].credential(tokens.access_token)).apiKey).toBe('ss_read_browser_fixture');
      expect(await page.content()).not.toContain(device.device_code);
    } finally { controller.abort(); await automaticLogin.catch(() => {}); }
  } finally {
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
    if (callbackServer.listening) await new Promise(resolve => callbackServer.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
