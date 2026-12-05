import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { SupabaseCredentialStore } from '../dist/supabase-store.js';

// This writes disposable infrastructure fixtures only. It never touches app data.
const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
const first = new SupabaseCredentialStore(config);
const second = new SupabaseCredentialStore(config);
const prefix = 'smoke:' + randomBytes(24).toString('hex');
const keys = ['read', 'single-use', 'binding'].map(name => prefix + ':' + name);
try {
  await first.ping();
  const denied = new SupabaseCredentialStore({ ...config, storageKey: '0'.repeat(64) });
  await assert.rejects(denied.ping(), /unavailable/);
  const cross = new SupabaseCredentialStore({ ...config, namespace: config.namespace === 'mcp_preview' ? 'mcp_production' : 'mcp_preview' });
  await assert.rejects(cross.ping(), /unavailable/);
  await first.put(keys[0], { fixture: true, expires: Math.floor(Date.now() / 1000) + 60 });
  assert.equal((await second.get(keys[0])).fixture, true);
  const wrongEncryptionKey = new SupabaseCredentialStore({ ...config, encryptionKey: '0'.repeat(64) });
  await assert.rejects(wrongEncryptionKey.get(keys[0]));
  await first.put(keys[1], { singleUse: true, expires: Math.floor(Date.now() / 1000) + 60 });
  const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => (i % 2 ? first : second).take(keys[1])));
  assert.ok(results.every(result => result.status === 'fulfilled'), 'All redemption attempts should complete');
  assert.equal(results.filter(result => result.value !== undefined).length, 1, 'Exactly one concurrent caller may redeem the record');
  assert.equal(await first.get(keys[1]), undefined);
  await assert.rejects(first.put(keys[2], { expires: Math.floor(Date.now() / 1000) - 30 }), /unavailable/);
  const response = await fetch(new URL('/rest/v1/rpc/socialsuite_mcp_storage', config.url), {
    method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'ping', environment: config.namespace }),
  });
  assert.equal(response.ok, false, 'Publishable key alone must not authorize storage access');
  console.log('Supabase MCP storage verified: secret gate, encryption, environment isolation, persistence, expiry and exactly-once concurrent redemption.');
} finally { await Promise.all(keys.map(key => first.remove(key))); }
