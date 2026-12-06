import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { SupabaseCredentialStore } from '../dist/supabase-store.js';

test('Supabase adapter encrypts and binds records, handles missing data and fails closed without retries', async () => {
  const records = new Map(); const requests = [];
  let down = false, limited = false;
  const http = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const request = JSON.parse(Buffer.concat(chunks)); requests.push(request);
    res.setHeader('Content-Type', 'application/json');
    if (down) { res.writeHead(503).end('{}'); return; }
    let result = null;
    if (request.operation === 'put') records.set(request.record_key, request.record_value);
    if (['get','take'].includes(request.operation)) result = records.get(request.record_key) || null;
    if (['remove','take'].includes(request.operation)) records.delete(request.record_key);
    if (request.operation === 'rate') result = { allowed: !limited };
    if (request.operation === 'ping') result = { ok: true };
    res.end(JSON.stringify(result));
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const config = { url: `http://127.0.0.1:${http.address().port}`, publishableKey: 'public', storageKey: randomBytes(32).toString('hex'), encryptionKey: randomBytes(32).toString('hex'), namespace: 'test' };
  const store = new SupabaseCredentialStore(config);
  try {
    await store.ping();
    await store.put('code:one', { apiKey: 'never-plaintext', expires: Math.floor(Date.now()/1000)+60 });
    assert.ok(!JSON.stringify(requests).includes('never-plaintext'));
    assert.ok(!JSON.stringify(requests).includes('code:one'));
    assert.ok(!JSON.stringify(requests).includes(config.storageKey));
    assert.equal((await new SupabaseCredentialStore(config).get('code:one')).apiKey, 'never-plaintext');
    await store.put('code:two', { other: true });
    const [first, second] = [...records.keys()]; records.set(second, records.get(first));
    await assert.rejects(store.get('code:two'), 'Ciphertext cannot be moved to another record key');
    assert.equal((await store.take('code:one')).apiKey, 'never-plaintext');
    assert.equal(await store.take('code:one'), undefined);
    const outcome = async () => {
      let status, body, next = false;
      const response = { set() { return this; }, status(value) { status=value; return this; }, json(value) { body=value; return this; } };
      await store.rateLimiter()({ headers: {}, socket: { remoteAddress: '127.0.0.1' } }, response, () => { next=true; });
      return { status, body, next };
    };
    assert.equal((await outcome()).next, true);
    limited = true; assert.equal((await outcome()).status, 429);
    down = true; assert.equal((await outcome()).status, 503);
    const count = requests.length;
    await assert.rejects(store.take('code:two'), /503/);
    assert.equal(requests.length, count+1, 'A failed single-use operation is never retried automatically');
    const previousVercel = process.env.VERCEL;
    const requestFor = (trusted, spoofed = '198.51.100.99') => ({ headers: { 'x-vercel-forwarded-for': trusted, 'x-forwarded-for': spoofed, forwarded: 'for=198.51.100.99' }, socket: { remoteAddress: '127.0.0.1' } });
    try {
      process.env.VERCEL = '1';
      const first = store.rateLimitKey(requestFor('203.0.113.10'));
      assert.match(first, /^[a-f0-9]{64}$/);
      assert.notEqual(first, store.rateLimitKey(requestFor('203.0.113.11')), 'Different platform client addresses must not share the proxy bucket');
      assert.equal(first, store.rateLimitKey(requestFor('203.0.113.10', '198.51.100.21')), 'Untrusted alternate forwarding headers cannot replace the platform client');
      assert.equal(store.rateLimitKey(requestFor('2001:db8::1')), store.rateLimitKey(requestFor('2001:db8::2')), 'IPv6 addresses in one subnet share their limit');
      delete process.env.VERCEL;
      assert.equal(store.rateLimitKey(requestFor('203.0.113.10')), store.rateLimitKey(requestFor('203.0.113.11')), 'Outside Vercel, forwarding headers are not trusted');
    } finally { if (previousVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = previousVercel; }
  } finally { await new Promise(resolve => http.close(resolve)); }
});
