// Explicit live pilot: asks for consent in the browser, keeps credentials only
// in memory, performs reads, and waits for the operator to revoke the test key.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { auth } from '@modelcontextprotocol/sdk/client/auth.js';

const endpoint = new URL(process.argv[2] || 'https://mcp.socialsuite.app/mcp');
if (endpoint.protocol !== 'https:' || endpoint.pathname !== '/mcp' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('Use an HTTPS /mcp endpoint.');
const state = randomBytes(32).toString('base64url');
let information, tokens, verifier, discovery, stage = 'starting', step = 'discovery', finished = false;
const checks = {};
const clients = [];
const callbackServer = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  res.setHeader('Cache-Control', 'no-store');
  if (url.pathname === '/status') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ stage, checks })); return; }
  if (url.pathname !== '/callback' || url.searchParams.get('state') !== state || !url.searchParams.get('code') || stage !== 'awaiting_consent') { res.writeHead(400).end('Invalid or already used callback.'); return; }
  stage = 'checking';
  res.setHeader('Content-Type', 'text/html');
  res.end('<!doctype html><title>SocialSuite MCP verification</title><h1>Connection received</h1><p>Read-only verification is running. You can close this tab.</p>');
  void verify(url.searchParams.get('code')).catch(error => {
    stage = 'failed'; process.exitCode = 1;
    // Never print OAuth responses, tokens, request headers or account content.
    console.error(JSON.stringify({ stage, step, checks, errorType: error.name }));
    void shutdown();
  });
});
await new Promise(resolve => callbackServer.listen(0, '127.0.0.1', resolve));
const callback = `http://127.0.0.1:${callbackServer.address().port}/callback`;
const provider = {
  redirectUrl: callback,
  clientMetadata: { client_name: 'SocialSuite temporary read-only verification', redirect_uris: [callback], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: 'mcp' },
  state: () => state,
  clientInformation: () => information,
  saveClientInformation: value => { information = value; },
  tokens: () => tokens,
  saveTokens: value => { tokens = value; },
  saveCodeVerifier: value => { verifier = value; },
  codeVerifier: () => verifier,
  discoveryState: () => discovery,
  saveDiscoveryState: value => { discovery = value; },
  redirectToAuthorization: url => { stage = 'awaiting_consent'; console.log(JSON.stringify({ stage, authorizationUrl: url.href, statusUrl: callback.replace('/callback', '/status') })); },
};
const timeout = setTimeout(() => { stage = 'timed_out'; process.exitCode = 1; console.error('Pilot timed out. Revoke the temporary API key in SocialSuite.'); void shutdown(); }, 15 * 60_000);
async function shutdown() {
  if (finished) return;
  finished = true; clearTimeout(timeout);
  if (tokens && information) {
    try {
      const cleanup = await fetch(new URL('/revoke', endpoint), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: information.client_id, token: tokens.refresh_token }) });
      console.log(JSON.stringify({ oauthGrantCleanup: cleanup.status === 200 }));
    } catch { console.error('OAuth grant cleanup could not be confirmed. Revoke the temporary API key in SocialSuite.'); }
  }
  await Promise.all(clients.map(client => client.close().catch(() => {})));
  await new Promise(resolve => callbackServer.close(resolve));
}
async function connect() {
  const client = new Client({ name: 'socialsuite-live-pilot', version: '1.0.0' });
  clients.push(client);
  await client.connect(new StreamableHTTPClientTransport(endpoint, { authProvider: provider }));
  return client;
}
async function verify(code) {
  step = 'pkce_code_exchange';
  assert.equal(await auth(provider, { serverUrl: endpoint, authorizationCode: code }), 'AUTHORIZED');
  checks.pkceCodeExchange = true;
  const client = await connect();
  step = 'tool_discovery';
  const tools = (await client.listTools()).tools;
  assert.ok(tools.length >= 155); checks.discoveredTools = tools.length;
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name} must succeed`);
    return JSON.parse(result.content.find(item => item.type === 'text').text);
  };
  step = 'identity_and_catalog';
  const identity = await call('socialsuite_whoami');
  assert.equal(identity.apiKey?.permission, 'read', 'Pilot identity must confirm read access');
  await call('socialsuite_get_agent_catalog');
  checks.identityAndCatalog = true;
  step = 'workspace_read';
  await call('socialsuite_workspace_overview', { limit: 1 });
  checks.workspaceRead = true;
  step = 'guides_and_resources';
  for (const topic of ['overview', 'workflows', 'reports', 'analytics', 'super-ai', 'image-studio']) {
    const guide = await call('socialsuite_get_workflow_guide', { topic });
    assert.equal(guide.revision.length, 64); assert.ok(guide.markdown.length > 100);
  }
  const resources = (await client.listResources()).resources;
  assert.equal(resources.length, 6);
  for (const resource of resources) assert.ok((await client.readResource({ uri: resource.uri })).contents.length);
  checks.guidesAndResources = true;
  step = 'refresh_rotation';
  const oldRefresh = tokens.refresh_token;
  assert.equal(await auth(provider, { serverUrl: endpoint }), 'AUTHORIZED');
  assert.notEqual(tokens.refresh_token, oldRefresh); checks.refreshRotation = true;
  const tokenForm = values => fetch(new URL('/token', endpoint), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: information.client_id, ...values }) });
  assert.equal((await tokenForm({ grant_type: 'refresh_token', refresh_token: oldRefresh, resource: endpoint.href })).status, 400);
  checks.refreshReplayDenied = true;
  step = 'reconnection';
  const reconnected = await connect();
  assert.ok(!(await reconnected.callTool({ name: 'socialsuite_whoami', arguments: {} })).isError);
  checks.reconnection = true;
  stage = 'awaiting_api_key_revocation';
  step = 'underlying_key_revocation';
  console.log(JSON.stringify({ stage, checks, cleanupClientId: information.client_id }));
  // Key revocation is done in the account UI by the operator. No writes or paid
  // workflows are invoked by this script, including permission-denial probes.
  while (!finished) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const response = await fetch(endpoint, { method: 'GET', headers: { Authorization: `Bearer ${tokens.access_token}` } });
    checks.lastAuthenticatedProbeStatus = response.status;
    if (response.status === 401) break;
    assert.equal(response.status, 405, 'An authenticated GET remains method-denied until key revocation makes it unauthorized');
  }
  if (finished) return;
  checks.underlyingKeyRevocation = true;
  const refreshAfterRevoke = await tokenForm({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: endpoint.href });
  checks.revokedKeyRefreshStatus = refreshAfterRevoke.status;
  assert.ok([400, 401].includes(refreshAfterRevoke.status), 'A revoked key must be rejected by the OAuth token endpoint');
  const revoked = await fetch(new URL('/revoke', endpoint), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: information.client_id, token: tokens.refresh_token }) });
  assert.equal(revoked.status, 200); checks.oauthGrantRevocation = true;
  stage = 'passed'; console.log(JSON.stringify({ stage, endpoint: endpoint.href, checks, cleanupClientId: information.client_id }));
  tokens = undefined;
  await shutdown();
}
try { assert.equal(await auth(provider, { serverUrl: endpoint, scope: 'mcp' }), 'REDIRECT'); }
catch (error) { process.exitCode = 1; console.error(JSON.stringify({ stage: 'discovery_failed', errorType: error.name })); await shutdown(); }
