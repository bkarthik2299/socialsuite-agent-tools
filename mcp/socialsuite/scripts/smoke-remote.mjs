import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const endpoint = new URL(process.argv[2] || 'https://mcp.socialsuite.app/mcp');
if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/mcp') throw new Error('Provide an HTTPS /mcp endpoint without embedded credentials.');
const origin = endpoint.origin;
const health = await fetch(origin + '/healthz'); assert.equal(health.status, 200);
const version = await health.json(); assert.equal(version.oauth, true);
const ready = await fetch(origin + '/readyz'); assert.equal(ready.status, 200); assert.equal((await ready.json()).ready, true);
const denied = await fetch(endpoint, { method: 'POST', redirect: 'manual' }); assert.equal(denied.status, 401);
assert.equal(denied.headers.get('www-authenticate'), `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`);
const invalid = await fetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ss_read_deliberately_invalid_release_probe' }, redirect: 'manual' });
assert.equal(invalid.status, 401, 'An invalid API key must trigger authentication, including with older Agent API error responses');
assert.equal(invalid.headers.get('www-authenticate'), denied.headers.get('www-authenticate'));
const metadata = await (await fetch(origin + '/.well-known/oauth-protected-resource/mcp')).json();
assert.equal(metadata.resource, endpoint.href);
const authorization = await (await fetch(origin + '/.well-known/oauth-authorization-server')).json();
assert.equal(authorization.issuer, origin + '/');
for (const field of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint', 'revocation_endpoint', 'device_authorization_endpoint']) {
  assert.equal(new URL(authorization[field]).origin, origin, `${field} must remain on this OAuth issuer`);
}
assert.ok(authorization.code_challenge_methods_supported.includes('S256'));
assert.ok(authorization.grant_types_supported.includes('refresh_token'));
assert.ok(authorization.grant_types_supported.includes('urn:ietf:params:oauth:grant-type:device_code'));
const credential = process.env.SOCIALSUITE_API_KEY || process.env.SOCIALSUITE_MCP_ACCESS_TOKEN;
let toolCount;
if (credential) {
  const client = new Client({ name: 'socialsuite-release-verification', version: '1.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { Authorization: `Bearer ${credential}` } } }));
    toolCount = (await client.listTools()).tools.length;
    const guides = ['overview', 'super-ai', 'reports', 'tool-map'];
    for (const [name,args] of [['socialsuite_whoami',{}],['socialsuite_get_agent_catalog',{}],
      ...guides.map(topic => ['socialsuite_get_workflow_guide', { topic }])]) {
      const result=await client.callTool({name,arguments:args});
      assert.ok(!result.isError, `${name} failed`);
      if (args.topic) {
        const guide = JSON.parse(result.content[0].text);
        assert.equal(guide.topic, args.topic);
        assert.equal(guide.connectorVersion, version.connectorVersion);
        assert.equal(guide.skillVersion, version.skillVersion);
      }
    }
  } finally { await client.close(); }
}
console.log(JSON.stringify({ endpoint:endpoint.href, connectorVersion:version.connectorVersion, skillVersion:version.skillVersion, ready:true, oauthDiscovery:true, unauthenticatedRequestsDenied:true, accountToolChecks:credential?'passed':'not run; set SOCIALSUITE_API_KEY or SOCIALSUITE_MCP_ACCESS_TOKEN', toolCount },null,2));
