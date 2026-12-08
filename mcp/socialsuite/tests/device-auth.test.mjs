import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
const grant = 'urn:ietf:params:oauth:grant-type:device_code';

test('device authorization: separate instances, automatic polling, CSRF, binding, expiry, races, refresh and revocation', async t => {
  let revoked = false;
  const upstream = createServer(async (req, res) => {
    for await (const _ of req) { /* Drain fixture request. */ }
    res.setHeader('Content-Type', 'application/json');
    if (revoked || req.headers.authorization !== 'Bearer ss_write_device_fixture') { res.writeHead(400).end('{"error":"Invalid or revoked SocialSuite API key"}'); return; }
    res.end('{"result":{"permission":"write"}}');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  process.env.SOCIALSUITE_AGENT_API_URL = `http://127.0.0.1:${upstream.address().port}`;
  const { createRemoteApp } = await import('../dist/remote.js');
  const { SocialSuiteOAuth } = await import('../dist/oauth.js');
  const records = new Map();
  const live = id => { const v = records.get(id); return v?.expires && v.expires <= Math.floor(Date.now() / 1000) ? undefined : structuredClone(v); };
  const store = { async put(id, value) { records.set(id, structuredClone(value)); }, async get(id) { return live(id); }, async take(id) { const value = live(id); records.delete(id); return value; }, async remove(id) { records.delete(id); } };
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const options = { publicUrl: base, rateLimiter: (_req, _res, next) => next() };
  const providers = [new SocialSuiteOAuth(store, new URL(base)), new SocialSuiteOAuth(store, new URL(base))];
  const apps = providers.map(oauth => createRemoteApp({ ...options, oauth }));
  server.on('request', (req, res) => apps[req.headers['x-instance'] === 'two' ? 1 : 0](req, res));
  const realNow = Date.now;
  let offset = 0;
  Date.now = () => realNow() + offset;
  const advance = seconds => { offset += seconds * 1000; };
  async function post(path, values, headers = {}) {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(values), redirect: 'manual' });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, json: response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : undefined };
  }
  async function register(extra = {}) {
    const response = await fetch(base + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Cloud test agent', token_endpoint_auth_method: 'none', grant_types: [grant, 'refresh_token'], response_types: [], ...extra }) });
    assert.equal(response.status, 201);
    return response.json();
  }
  const start = async (client, extra = {}) => {
    const response = await post('/device_authorization', { client_id: client.client_id, scope: 'mcp', resource: base + '/mcp', ...extra });
    assert.equal(response.status, 200); return response.json;
  };
  const poll = (client, device, extra = {}) => post('/token', { client_id: client.client_id, grant_type: grant, device_code: device.device_code, resource: base + '/mcp', ...extra }, { 'x-instance': 'two' });
  async function browser(device) {
    const response = await fetch(device.verification_uri_complete);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.ok(!html.includes(device.device_code), 'Device secret must stay out of browser HTML');
    return { nonce: /name="nonce" value="([^"]+)"/.exec(html)[1], cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  const approve = (b, decision = 'approve', apiKey = 'ss_write_device_fixture', headers = {}) => post('/device/approve', { nonce: b.nonce, decision, apiKey }, { Cookie: b.cookie, Origin: base, ...headers });
  try {
    const client = await register(), other = await register();
    await t.test('discovery advertises additive grants and device-only DCR has no redirect requirement', async () => {
      const metadata = await (await fetch(base + '/.well-known/oauth-authorization-server')).json();
      assert.equal(metadata.device_authorization_endpoint, base + '/device_authorization');
      assert.deepEqual(metadata.grant_types_supported, ['authorization_code', 'refresh_token', grant]);
      assert.deepEqual(client.redirect_uris, []);
      const browserOnly = await register({ grant_types: ['authorization_code'], redirect_uris: [base + '/callback'] });
      assert.equal((await post('/device_authorization', { client_id: browserOnly.client_id })).json.error, 'unauthorized_client');
      assert.equal((await post('/device_authorization', { client_id: client.client_id, scope: 'admin' })).json.error, 'invalid_scope');
      assert.equal((await post('/device_authorization', { client_id: client.client_id, resource: 'https://other.example/mcp' })).json.error, 'invalid_target');
    });
    await t.test('approval stays hosted and polling on another instance completes without a callback', async () => {
      const device = await start(client);
      assert.equal(device.interval, 5); assert.equal(device.expires_in, 600);
      assert.equal(new URL(device.verification_uri_complete).origin, base);
      assert.equal((await poll(client, device)).json.error, 'authorization_pending');
      assert.equal((await poll(other, device)).json.error, 'invalid_grant');
      assert.equal((await poll(client, device, { resource: 'https://other.example/mcp' })).json.error, 'invalid_target');
      const b = await browser(device);
      assert.equal((await approve(b, 'approve', 'bad-key')).status, 401);
      assert.equal((await approve(b, 'approve', undefined, { Origin: 'https://attacker.example' })).status, 403);
      assert.equal((await approve(b, 'approve', undefined, { Cookie: '' })).status, 403);
      const approval = await approve(b);
      assert.equal(approval.status, 200); assert.equal(approval.headers.get('location'), null);
      assert.match(approval.text, /finish connecting automatically/);
      assert.ok(!approval.text.includes(device.device_code)); assert.ok(!approval.text.includes('ss_write_device_fixture'));
      advance(5);
      const tokens = (await poll(client, device)).json;
      assert.match(tokens.access_token, /^ssm_at_/); assert.match(tokens.refresh_token, /^ssm_rt_/);
      assert.equal((await providers[1].credential(tokens.access_token)).apiKey, 'ss_write_device_fixture');
      assert.equal((await poll(client, device)).json.error, 'invalid_grant');
      assert.equal((await approve(b)).status, 400);
      const refresh = await post('/token', { client_id: client.client_id, grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: base + '/mcp' });
      assert.equal(refresh.status, 200);
      assert.equal((await post('/token', { client_id: client.client_id, grant_type: 'refresh_token', refresh_token: tokens.refresh_token })).json.error, 'invalid_grant');
      await post('/revoke', { client_id: client.client_id, token: refresh.json.refresh_token });
      await assert.rejects(providers[0].credential(refresh.json.access_token));
    });
    await t.test('polling backoff, denial and expiry do not issue tokens', async () => {
      const device = await start(client);
      assert.equal((await poll(client, device)).json.error, 'authorization_pending');
      assert.equal((await poll(client, device)).json.error, 'slow_down');
      advance(5);
      assert.equal((await poll(client, device)).json.error, 'slow_down');
      const b = await browser(device);
      assert.equal((await approve(b, 'deny', '')).status, 200);
      advance(15);
      assert.equal((await poll(client, device)).json.error, 'access_denied');
      const expired = await start(client), eb = await browser(expired);
      advance(601);
      assert.equal((await approve(eb)).status, 400);
      assert.equal((await poll(client, expired)).json.error, 'expired_token');
      assert.equal((await poll(client, { device_code: 'bad' })).json.error, 'invalid_grant');
    });
    await t.test('concurrent browsers and polls issue a single grant/token pair', async () => {
      const device = await start(client);
      const [a, b] = await Promise.all([browser(device), browser(device)]);
      const approvals = await Promise.all([approve(a), approve(b)]);
      assert.deepEqual(approvals.map(x => x.status).sort(), [200, 400]);
      const replies = await Promise.all(Array.from({ length: 4 }, () => poll(client, device)));
      assert.equal(replies.filter(x => x.json.access_token).length, 1);
      const token = replies.find(x => x.json.access_token).json;
      revoked = true;
      const refresh = await post('/token', { client_id: client.client_id, grant_type: 'refresh_token', refresh_token: token.refresh_token });
      assert.equal(refresh.json.error, 'invalid_grant');
      assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + token.access_token } })).status, 401);
    });
  } finally {
    Date.now = realNow;
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
  }
});
