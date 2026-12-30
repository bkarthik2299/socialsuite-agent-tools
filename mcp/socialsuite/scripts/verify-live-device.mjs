import assert from 'node:assert/strict';

// No callback listener, localhost redirect or printed credentials. With no key,
// verify the complete hosted cancellation flow without granting account access.
const endpoint = new URL(process.argv[2] || 'https://mcp.socialsuite.app/mcp');
assert.ok(endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash && endpoint.pathname === '/mcp', 'Use an HTTPS /mcp endpoint without credentials.');
const origin = endpoint.origin;
const grant = 'urn:ietf:params:oauth:grant-type:device_code';
const metadata = await (await fetch(origin + '/.well-known/oauth-authorization-server')).json();
assert.equal(metadata.device_authorization_endpoint, origin + '/device_authorization');
assert.ok(metadata.grant_types_supported.includes(grant));
const post = (path, values, headers = {}) => fetch(origin + path, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(values) });
const registration = await fetch(origin + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'SocialSuite device release verification', token_endpoint_auth_method: 'none', grant_types: [grant, 'refresh_token'], response_types: [] }) });
assert.equal(registration.status, 201);
const client = await registration.json();
const start = await post('/device_authorization', { client_id: client.client_id, scope: 'mcp', resource: endpoint.href });
assert.equal(start.status, 200);
const device = await start.json();
const pollValues = { client_id: client.client_id, grant_type: grant, device_code: device.device_code, resource: endpoint.href };
assert.equal((await (await post('/token', pollValues)).json()).error, 'authorization_pending');
const page = await fetch(device.verification_uri_complete, { redirect: 'manual' });
assert.equal(page.status, 200);
const html = await page.text();
assert.ok(!html.includes(device.device_code));
const nonce = /name="nonce" value="([^"]+)"/.exec(html)?.[1];
const cookie = page.headers.get('set-cookie')?.split(';')[0];
assert.ok(nonce && cookie);
const apiKey = process.env.SOCIALSUITE_API_KEY;
const approval = await post('/device/approve', { nonce, decision: apiKey ? 'approve' : 'deny', ...(apiKey ? { apiKey } : {}) }, { Cookie: cookie, Origin: origin });
assert.equal(approval.status, 200);
assert.equal(approval.headers.get('location'), null, 'Approval must stay hosted instead of redirecting to localhost.');
assert.ok(!(await approval.text()).includes(device.device_code));
await new Promise(resolve => setTimeout(resolve, device.interval * 1000 + 200));
const response = await post('/token', pollValues);
const result = await response.json();
if (!apiKey) assert.equal(result.error, 'access_denied');
else {
  assert.equal(response.status, 200);
  assert.ok(result.access_token && result.refresh_token);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const mcp = new Client({ name: 'device-release-verification', version: '1.0.0' });
  try {
    await mcp.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { Authorization: `Bearer ${result.access_token}` } } }));
    const names = new Set((await mcp.listTools()).tools.map(tool => tool.name));
    assert.ok(names.size >= 177);
    for (const action of ['whoami', 'get_agent_catalog', 'get_workflow_guide', 'super_ai_quote', 'reports_data', 'analytics_dashboard']) {
      assert.ok(names.has('socialsuite_' + action), 'Missing ' + action);
    }
    assert.ok(!(await mcp.callTool({ name: 'socialsuite_whoami', arguments: {} })).isError);
    const refresh = await post('/token', { client_id: client.client_id, grant_type: 'refresh_token', refresh_token: result.refresh_token, resource: endpoint.href });
    assert.equal(refresh.status, 200);
    const rotated = await refresh.json();
    assert.equal((await post('/revoke', { client_id: client.client_id, token: rotated.refresh_token })).status, 200);
    assert.equal((await fetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${result.access_token}` } })).status, 401);
  } finally {
    await mcp.close();
    // Cleanup on test failure too. Revokes this new OAuth grant only, never the
    // existing API key or another user's connection.
    await post('/revoke', { client_id: client.client_id, token: result.refresh_token });
  }
}
assert.equal((await (await post('/token', pollValues)).json()).error, 'invalid_grant');
console.log(JSON.stringify({ endpoint: endpoint.href, metadata: 'passed', pending: 'passed', hostedApprovalWithoutCallback: 'passed', result: apiKey ? 'approved, read-only discovery, refresh and grant revocation passed' : 'cancellation passed; no account access granted', replay: 'denied' }, null, 2));
