import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

test('remote MCP: isolated credentials, full discovery, live guides, file safety, OAuth PKCE, refresh and revocation', async () => {
  const calls = [];
  let uploaded;
  let revoked = false;
  let unavailable = false;
  let unavailableStatus = 502;
  const upstream = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'PUT') { uploaded = Buffer.concat(chunks); res.end('{}'); return; }
    const key = req.headers.authorization;
    if (unavailable) { res.writeHead(unavailableStatus).end('{"error":"Upstream unavailable"}'); return; }
    // Match production Agent API's legacy 400 classification for invalid keys.
    if (revoked && key === 'Bearer ss_read_alice') { res.writeHead(400).end('{"error":"Invalid or revoked SocialSuite API key"}'); return; }
    if (!['Bearer ss_read_alice', 'Bearer ss_write_bob'].includes(key)) { res.writeHead(400).end('{"error":"Invalid or revoked SocialSuite API key"}'); return; }
    const body = JSON.parse(Buffer.concat(chunks).toString()); calls.push({ key, ...body });
    await new Promise(r => setTimeout(r, key.includes('alice') ? 15 : 1));
    if (key.includes('alice') && body.action === 'ensure_project') { res.writeHead(403).end('{"error":"Read key cannot edit"}'); return; }
    const result = body.action === 'prepare_studio_upload' ? { path: 'org/image.png', signedUrl: `http://127.0.0.1:${upstream.address().port}/upload` } : { identity: key, ...body };
    res.end(JSON.stringify({ result }));
  });
  await new Promise(r => upstream.listen(0, '127.0.0.1', r));
  process.env.SOCIALSUITE_AGENT_API_URL = `http://127.0.0.1:${upstream.address().port}`;
  process.env.SOCIALSUITE_API_KEY = 'ss_write_bob'; // Must never become a remote fallback.
  const { createRemoteApp } = await import('../dist/remote.js');
  const { AuthStore } = await import('../dist/auth-store.js');
  const { SocialSuiteOAuth } = await import('../dist/oauth.js');
  const directory = await mkdtemp(join(tmpdir(), 'ss-mcp-auth-'));
  const encryptionKey = randomBytes(32).toString('hex');
  const http = createServer(); await new Promise(r => http.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${http.address().port}`;
  const store = new AuthStore(directory, encryptionKey);
  const oauth = new SocialSuiteOAuth(store, new URL(base));
  // The protocol fixture supplies a local limiter explicitly, including when
  // the build runs inside Vercel. Shared storage limiting is tested separately.
  http.on('request', createRemoteApp({ publicUrl: base, oauth, rateLimiter: (_req, _res, next) => next() }));
  const clients = [];
  const connect = async key => {
    const client = new Client({ name: 'generic-sdk-client', version: '1.0.0' });
    clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
    return client;
  };
  const form = (path, values, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(values), redirect: 'manual' });
  const tool = async (client, name, args = {}) => client.callTool({ name: `socialsuite_${name}`, arguments: args });
  const data = result => JSON.parse(result.content[0].text);
  try {
    assert.equal((await fetch(base + '/healthz')).status, 200);
    assert.equal((await fetch(base + '/mcp', { method: 'POST' })).status, 401);
    assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer invalid' } })).status, 401);
    assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.equal(await new Promise(resolve => { const req = request(base + '/mcp', { method: 'POST', headers: { Host: 'evil.example' } }, res => { res.resume(); resolve(res.statusCode); }); req.end(); }), 403);
    const [alice, bob] = await Promise.all([connect('ss_read_alice'), connect('ss_write_bob')]);
    const [a, b] = await Promise.all([tool(alice, 'whoami'), tool(bob, 'whoami')]);
    assert.equal(data(a).identity, 'Bearer ss_read_alice'); assert.equal(data(b).identity, 'Bearer ss_write_bob');
    const slowBody = JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/call', params: { name: 'socialsuite_whoami', arguments: {} } });
    const slow = await new Promise((resolve, reject) => {
      const req = request(base+'/mcp', { method: 'POST', headers: { Authorization: 'Bearer ss_read_alice', 'Content-Type':'application/json', Accept:'application/json, text/event-stream', 'Mcp-Protocol-Version':'2025-11-25' } }, res => {
        const chunks=[]; res.on('data',chunk=>chunks.push(chunk)); res.on('end',()=>resolve(JSON.parse(Buffer.concat(chunks))));
      });
      req.on('error',reject); req.write(slowBody.slice(0,10));
      setTimeout(()=>req.end(slowBody.slice(10)),100);
    });
    assert.equal(data(slow.result).identity,'Bearer ss_read_alice','A body arriving after authentication must retain the correct caller credential');
    assert.equal((await tool(alice, 'ensure_project', { name: 'Test' })).isError, true);
    assert.equal(data(await tool(bob, 'ensure_project', { name: 'Test' })).identity, 'Bearer ss_write_bob');
    assert.equal(data(await tool(bob, 'create_account_api_key', { name: 'Write default fixture' })).input.permission, 'write');
    assert.equal(data(await tool(bob, 'create_account_api_key', { name: 'Explicit Read fixture', permission: 'read' })).input.permission, 'read');
    unavailable = true;
    assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ss_read_alice' } })).status, 503);
    unavailableStatus = 400;
    assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ss_read_alice' } })).status, 503, 'Unrelated backend 400 responses must not be treated as invalid credentials');
    unavailableStatus = 502;
    unavailable = false;
    assert.equal((await alice.listTools()).tools.length, 177);
    for (const topic of ['overview', 'workflows', 'reports', 'analytics', 'super-ai', 'image-studio', 'tool-map', 'brand-guide']) {
      const guide = data(await tool(alice, 'get_workflow_guide', { topic }));
      assert.ok(guide.markdown.length > 100); assert.equal(guide.revision.length, 64);
    }
    assert.equal((await alice.listResources()).resources.length, 8);
    assert.match((await alice.readResource({ uri: 'socialsuite://guides/reports' })).contents[0].text, /report/i);
    const before = calls.length;
    assert.equal((await tool(bob, 'upload_studio_image', { filePath: '/etc/passwd' })).isError, true);
    assert.equal(calls.slice(before).filter(c => c.action !== 'whoami').length, 0, 'Remote file paths must be rejected before upstream upload preparation');
    const bytes = Buffer.from('test image');
    const upload = await tool(bob, 'upload_studio_image', { fileName: 'test.png', dataBase64: bytes.toString('base64') });
    assert.equal(upload.isError, undefined); assert.deepEqual(uploaded, bytes);
    assert.equal((await tool(bob, 'upload_studio_image', { fileName: '../secret.png', dataBase64: 'YQ==' })).isError, true);
    const metadata = await (await fetch(base + '/.well-known/oauth-protected-resource/mcp')).json();
    assert.equal(metadata.resource, base + '/mcp');
    const registration = await fetch(base + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Portable agent', redirect_uris: ['http://127.0.0.1:43210/callback'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
    assert.equal(registration.status, 201);
    const client = await registration.json();
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({ client_id: client.client_id, response_type: 'code', redirect_uri: client.redirect_uris[0], code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 'keep-me', resource: base + '/mcp', scope: 'mcp' });
    const authorization = await fetch(base + '/authorize?' + query);
    assert.equal(authorization.status, 200);
    assert.ok(authorization.headers.get('content-security-policy').includes("form-action 'self' http://127.0.0.1:43210;"));
    assert.equal(authorization.headers.get('referrer-policy'), 'same-origin');
    const html = await authorization.text(); const pending = html.match(/name="pending" value="([^"]+)"/)[1];
    const cookie = authorization.headers.get('set-cookie').split(';')[0];
    assert.equal((await form('/consent', { pending, apiKey: 'ss_read_alice' }, { Origin: base })).status, 403, 'CSRF cookie required');
    for (const origin of ['null', 'https://evil.example', undefined]) {
      assert.equal((await form('/consent', { pending, apiKey: 'ss_read_alice' }, { ...(origin ? { Origin: origin } : {}), Cookie: cookie })).status, 403, 'Invalid or missing origins must remain denied');
    }
    const consent = await form('/consent', { pending, apiKey: 'ss_read_alice' }, { Origin: base, Cookie: cookie });
    assert.equal(consent.status, 303);
    const callback = new URL(consent.headers.get('location'));
    assert.equal(callback.searchParams.get('state'), 'keep-me');
    const exchange = { grant_type: 'authorization_code', client_id: client.client_id, redirect_uri: client.redirect_uris[0], code: callback.searchParams.get('code'), code_verifier: verifier, resource: base + '/mcp' };
    assert.equal((await form('/token', { ...exchange, code_verifier: 'wrong' })).status, 400);
    assert.equal((await form('/token', { ...exchange, redirect_uri: 'http://127.0.0.1:43210/other' })).status, 400);
    const tokenResponse = await form('/token', exchange); assert.equal(tokenResponse.status, 200);
    const tokens = await tokenResponse.json();
    assert.equal((await form('/token', exchange)).status, 400, 'Codes are single use');
    const oauthClient = await connect(tokens.access_token);
    assert.equal(data(await tool(oauthClient, 'whoami')).identity, 'Bearer ss_read_alice');
    revoked = true;
    assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + tokens.access_token } })).status, 401, 'OAuth does not bypass underlying key revocation');
    revoked = false;
    const restored = new SocialSuiteOAuth(new AuthStore(directory, encryptionKey), new URL(base));
    assert.equal((await restored.credential(tokens.access_token)).apiKey, 'ss_read_alice', 'Tokens survive a new server instance');
    const refresh = { grant_type: 'refresh_token', client_id: client.client_id, refresh_token: tokens.refresh_token, resource: base + '/mcp' };
    // Simulate deploying custom-domain support after a user connected on the
    // original address. Their existing grant and resource must still refresh.
    const { createHostedApp } = await import('../dist/hosted-app.js');
    const rateKeyCalls = [];
    http.removeAllListeners('request');
    http.on('request', createHostedApp({
      publicUrls: [base, 'https://mcp.socialsuite.test'],
      store: Object.assign(store, { ping: async () => {}, rateLimitKey: req => { rateKeyCalls.push(req.headers['x-vercel-forwarded-for']); return 'fixture-' + (req.headers['x-vercel-forwarded-for'] || 'local'); } }),
      rateLimiter: (_req, _res, next) => next(),
    }));
    const custom = async (path, method = 'GET', extraHeaders = {}) => new Promise((resolve, reject) => {
      const req = request(base + path, { method, headers: { Host: 'mcp.socialsuite.test', ...extraHeaders } }, res => {
        const chunks = []; res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      });
      req.on('error', reject); req.end();
    });
    assert.equal((await custom('/readyz')).status, 200);
    const customMetadata = await custom('/.well-known/oauth-protected-resource/mcp');
    assert.equal(JSON.parse(customMetadata.body).resource, 'https://mcp.socialsuite.test/mcp');
    const customIssuer = await custom('/.well-known/oauth-authorization-server');
    assert.equal(JSON.parse(customIssuer.body).issuer, 'https://mcp.socialsuite.test/');
    assert.match((await custom('/mcp', 'POST')).headers['www-authenticate'], /https:\/\/mcp\.socialsuite\.test\/\.well-known/);
    assert.equal((await custom('/mcp', 'POST', { Origin: 'https://evil.example' })).status, 403);
    const forwardedHeaders = { 'x-vercel-forwarded-for': '203.0.113.10', 'x-forwarded-for': '198.51.100.99', Forwarded: 'for=198.51.100.99' };
    for (const [path, method] of [['/authorize', 'GET'], ['/register', 'POST'], ['/token', 'POST'], ['/revoke', 'POST']]) {
      assert.equal((await custom(path, method, forwardedHeaders)).status, 400);
    }
    assert.deepEqual(rateKeyCalls, Array(4).fill('203.0.113.10'), 'Every SDK OAuth limiter must use the injected trusted client key');
    assert.equal((await (await fetch(base + '/.well-known/oauth-protected-resource/mcp')).json()).resource, base + '/mcp');
    assert.equal(await new Promise(resolve => { const req = request(base + '/healthz', { headers: { Host: 'evil.example' } }, res => { res.resume(); resolve(res.statusCode); }); req.end(); }), 403);
    assert.equal((await form('/token', { ...refresh, resource: 'https://evil.example/mcp' })).status, 400);
    const rotated = await form('/token', refresh); assert.equal(rotated.status, 200);
    const newTokens = await rotated.json(); assert.notEqual(newTokens.refresh_token, tokens.refresh_token);
    assert.equal((await form('/token', refresh)).status, 400);
    const currentRefresh = { ...refresh, refresh_token: newTokens.refresh_token };
    unavailable = true;
    const temporaryFailure = await form('/token', currentRefresh);
    assert.equal(temporaryFailure.status, 500);
    assert.equal((await temporaryFailure.json()).error, 'server_error');
    unavailable = false;
    revoked = true;
    const revokedRefresh = await form('/token', currentRefresh);
    assert.equal(revokedRefresh.status, 400);
    assert.equal((await revokedRefresh.json()).error, 'invalid_grant');
    revoked = false;
    assert.equal((await form('/revoke', { client_id: client.client_id, token: newTokens.refresh_token })).status, 200);
    await assert.rejects(restored.credential(tokens.access_token));
    const persisted = await Promise.all((await readdir(directory)).map(file => readFile(join(directory, file), 'utf8')));
    assert.ok(persisted.every(raw => !raw.includes('ss_read_alice') && !raw.includes('Portable agent')), 'OAuth data is encrypted at rest');
    assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + tokens.access_token } })).status, 401);
    await store.put('single-use', { secret: 'one' });
    const consumed = await Promise.all(Array.from({ length: 8 }, () => store.take('single-use')));
    assert.equal(consumed.filter(Boolean).length, 1, 'Concurrent code/refresh consumption has exactly one winner');
  } finally {
    await Promise.all(clients.map(c => c.close()));
    await new Promise(r => http.close(r)); await new Promise(r => upstream.close(r));
    await rm(directory, { recursive: true, force: true });
  }
});
