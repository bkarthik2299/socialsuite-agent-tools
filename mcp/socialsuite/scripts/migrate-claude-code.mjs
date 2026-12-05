// Explicit opt-in only. Never discover or rewrite other applications' configuration.
import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export async function migrateClaudeCode({ configPath, url, serverName = 'socialsuite', apply = false, apiKey = process.env.SOCIALSUITE_API_KEY }) {
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/mcp') throw new Error('Use the exact HTTPS /mcp endpoint, without credentials or query parameters.');
  if (!apiKey) throw new Error('Set SOCIALSUITE_API_KEY for the read-only connection check. It will not be written into the migrated configuration.');
  const path = resolve(configPath);
  const original = await readFile(path, 'utf8');
  const config = JSON.parse(original);
  if (!config.mcpServers || !Object.hasOwn(config.mcpServers, serverName)) throw new Error('The named MCP server must already exist in this Claude Code configuration. Nothing was changed.');
  const client = new Client({ name: 'socialsuite-migration-check', version: '1.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { Authorization: `Bearer ${apiKey}` } } }));
    const { tools } = await client.listTools();
    for (const name of ['socialsuite_whoami', 'socialsuite_get_workflow_guide']) if (!tools.some(tool => tool.name === name)) throw new Error(`Remote server is missing ${name}. Nothing was changed.`);
    for (const [name, args] of [['socialsuite_whoami', {}], ['socialsuite_get_workflow_guide', { topic: 'overview' }]]) {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) throw new Error('Remote identity or guide check failed. Nothing was changed.');
    }
  } finally { await client.close(); }
  config.mcpServers[serverName] = { type: 'http', url: endpoint.href };
  if (!apply) return { changed: false, verified: true, serverName, endpoint: endpoint.href, next: 'Rerun with --apply to back up and replace this entry. Then reconnect with the client OAuth flow.' };
  if (await readFile(path, 'utf8') !== original) throw new Error('Configuration changed during verification. Nothing was changed; retry from a fresh copy.');
  const suffix = randomBytes(8).toString('hex');
  const backup = path + '.before-remote-' + suffix;
  const temp = join(dirname(path), '.socialsuite-migration-' + suffix);
  await writeFile(backup, original, { flag: 'wx', mode: 0o600 });
  try {
    await writeFile(temp, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
  } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  return { changed: true, backup, serverName, endpoint: endpoint.href, next: 'Restart/reload Claude Code and complete SocialSuite OAuth. To roll back, restore the backup; local connector files and credentials were retained.' };
}

const { fileURLToPath } = await import('node:url');
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
  if (!value('--config') || !value('--url')) throw new Error('Usage: node scripts/migrate-claude-code.mjs --config /path/to/.mcp.json --url https://your-host/mcp [--server socialsuite] [--apply]');
  console.log(JSON.stringify(await migrateClaudeCode({ configPath: value('--config'), url: value('--url'), serverName: value('--server'), apply: args.includes('--apply') }), null, 2));
}
