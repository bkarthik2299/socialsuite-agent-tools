import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { migrateClaudeCode } from '../scripts/migrate-claude-code.mjs';

test('opt-in migration preserves other servers, backs up exactly, and refuses failed preflight', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ss-mcp-migration-'));
  const path = join(directory, '.mcp.json');
  const original = JSON.stringify({ mcpServers: { socialsuite: { command: 'node', args: ['/old/entry.js'], env: { SOCIALSUITE_API_KEY: 'local-secret' } }, other: { command: 'other' } }, unrelated: true }, null, 4);
  await writeFile(path, original);
  mock.method(Client.prototype, 'connect', async () => {});
  mock.method(Client.prototype, 'close', async () => {});
  mock.method(Client.prototype, 'listTools', async () => ({ tools: ['socialsuite_whoami', 'socialsuite_get_workflow_guide'].map(name => ({ name })) }));
  const call = mock.method(Client.prototype, 'callTool', async () => ({ content: [{ type: 'text', text: '{}' }] }));
  const options = { configPath: path, url: 'https://verified.example/mcp', apiKey: 'preflight-secret' };
  try {
    const dry = await migrateClaudeCode(options);
    assert.equal(dry.changed, false);
    assert.equal(await readFile(path, 'utf8'), original);
    assert.equal((await readdir(directory)).length, 1);
    call.mock.mockImplementation(async () => ({ isError: true, content: [] }));
    await assert.rejects(migrateClaudeCode({ ...options, apply: true }), /failed/);
    assert.equal(await readFile(path, 'utf8'), original);
    call.mock.mockImplementation(async () => ({ content: [{ type: 'text', text: '{}' }] }));
    const applied = await migrateClaudeCode({ ...options, apply: true });
    assert.equal(applied.changed, true);
    assert.equal(await readFile(applied.backup, 'utf8'), original);
    const migrated = JSON.parse(await readFile(path, 'utf8'));
    assert.deepEqual(migrated.mcpServers.socialsuite, { type: 'http', url: options.url });
    assert.deepEqual(migrated.mcpServers.other, { command: 'other' });
    assert.equal(migrated.unrelated, true);
    assert.ok(!(await readFile(path, 'utf8')).includes('secret'));
    await assert.rejects(migrateClaudeCode({ ...options, url: 'http://untrusted.example/mcp', apply: true }), /HTTPS/);
  } finally {
    mock.restoreAll();
    await rm(directory, { recursive: true, force: true });
  }
});
