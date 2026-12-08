import { randomBytes, randomInt } from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticateClient } from '@modelcontextprotocol/sdk/server/auth/middleware/clientAuth.js';
import { createOAuthMetadata } from '@modelcontextprotocol/sdk/server/auth/router.js';
import type { OAuthClientInformationFull, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import type { CredentialStore } from './auth-store.js';
import type { SocialSuiteOAuth } from './oauth.js';

export const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
const seconds = () => Math.floor(Date.now() / 1000);
const random = () => randomBytes(32).toString('base64url');
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const normalize = (s: unknown) => typeof s === 'string' ? s.toUpperCase().replace(/[-\s]/g, '') : '';
type Device = { clientId: string; issuer: string; userCode: string; validUntil: number; expires: number };
type Poll = { next: number; interval: number; expires: number };
type Result = { grant?: string; denied?: boolean; expires: number };
type Browser = { device: string; expires: number };
const error = (res: Response, code: string, description: string, status = 400) => res.status(status).json({ error: code, error_description: description });

/** RFC 8628: the browser never receives the device secret or OAuth tokens.
 * Generic encrypted records use the existing shared store's atomic take, so a
 * poll and an approval can run on different serverless instances. */
export function installDeviceAuthorization(app: Express, oauth: SocialSuiteOAuth, store: CredentialStore, validateKey: (key: string) => Promise<unknown>, issue: (client: string, grant: string) => Promise<OAuthTokens>, keyGenerator?: (req: Request) => string) {
  const base = oauth.baseUrl;
  const auth = authenticateClient({ clientsStore: oauth.clientsStore });
  const clientOf = (req: Request) => (req as Request & { client: OAuthClientInformationFull }).client;
  const form = express.urlencoded({ extended: false, limit: '4kb' });
  const limit = (max: number) => rateLimit({ windowMs: 60000, limit: max, standardHeaders: true, legacyHeaders: false, ...(keyGenerator ? { keyGenerator } : {}), message: { error: 'slow_down', error_description: 'Too many requests. Retry later.' } });
  const target = (req: Request, res: Response) => {
    if (req.body.resource !== undefined && req.body.resource !== oauth.resource.href) { error(res, 'invalid_target', 'Unexpected resource.'); return false; }
    if (req.body.scope !== undefined && (typeof req.body.scope !== 'string' || req.body.scope.split(' ').some((s: string) => s && s !== 'mcp'))) { error(res, 'invalid_scope', 'Only the mcp scope is supported.'); return false; }
    return true;
  };
  const page = (res: Response, body: string, status = 200) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" });
    res.status(status).type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Connect SocialSuite</title><style>body{font:16px system-ui;max-width:520px;margin:64px auto;padding:24px;color:#172033}input,button{box-sizing:border-box;width:100%;padding:12px;margin:12px 0}button{background:#244cc7;color:white;border:0;border-radius:8px}code{font-size:1.2em}</style>${body}</html>`);
  };

  // Override only AS discovery; the SDK still owns resource discovery, PKCE,
  // dynamic registration, refresh and revocation without any behavior change.
  app.get('/.well-known/oauth-authorization-server', (_req, res) => res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }).json({
    ...createOAuthMetadata({ provider: oauth, issuerUrl: base, scopesSupported: ['mcp'] }),
    device_authorization_endpoint: new URL('/device_authorization', base).href,
    grant_types_supported: ['authorization_code', 'refresh_token', DEVICE_GRANT],
  }));
  // RFC 7591 requires redirect_uris for redirect-based grants only. The SDK
  // schema requires the array even for device-only clients. Normalize omission
  // solely for an explicitly device-only registration; keep all SDK validation.
  app.post('/register', express.json({ limit: '100kb' }), (req, _res, next) => {
    const grants = req.body?.grant_types;
    if (req.body?.redirect_uris === undefined && Array.isArray(grants) && grants.includes(DEVICE_GRANT) && grants.every((g: unknown) => [DEVICE_GRANT, 'refresh_token'].includes(g as string))) req.body.redirect_uris = [];
    next();
  });
  app.options('/device_authorization', (_req, res) => res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }).status(204).end());
  app.post('/device_authorization', (_req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); next(); }, limit(20), form, auth, async (req, res) => {
    const client = clientOf(req);
    if (!client.grant_types?.includes(DEVICE_GRANT)) { error(res, 'unauthorized_client', 'Register a client supporting the device authorization grant.'); return; }
    if (!target(req, res)) return;
    const device = random();
    // Over 59 bits of user-code entropy plus the shared request limiter.
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const userCode = Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join('');
    const expires = seconds() + 600;
    // Retain the opaque marker briefly after authorization expiry so stores
    // that enforce TTL can still return RFC 8628 expired_token to the client.
    await store.put('device:' + device, { clientId: client.client_id, issuer: base.origin, userCode, validUntil: expires, expires: expires + 600 } satisfies Device);
    await store.put('device-user:' + userCode, { device, expires } satisfies Browser);
    await store.put('device-poll:' + device, { next: 0, interval: 5, expires } satisfies Poll);
    const verification = new URL('/device', base);
    const complete = new URL(verification); complete.searchParams.set('user_code', userCode.match(/.{1,4}/g)!.join('-'));
    res.json({ device_code: device, user_code: userCode.match(/.{1,4}/g)!.join('-'), verification_uri: verification.href, verification_uri_complete: complete.href, expires_in: 600, interval: 5 });
  });
  app.get('/device', async (req, res) => {
    const code = normalize(req.query.user_code);
    if (!code) { page(res, '<h1>Connect SocialSuite</h1><form method="get" action="/device"><label>Connection code<input name="user_code" required autocomplete="off" maxlength="20"></label><button>Continue</button></form>'); return; }
    const link = /^[A-Z2-9]{12}$/.test(code) ? await store.get<Browser>('device-user:' + code) : undefined;
    const record = link && await store.get<Device>('device:' + link.device);
    if (!link || !record || record.issuer !== base.origin || record.validUntil <= seconds()) { page(res, '<h1>Connection unavailable</h1><p>This code expired or was already approved. Restart sign-in from your agent if needed.</p>', 400); return; }
    const client = await oauth.clientsStore.getClient(record.clientId);
    if (!client) { page(res, '<h1>Connection unavailable</h1>', 400); return; }
    const nonce = random();
    await store.put('device-browser:' + nonce, { device: link.device, expires: record.validUntil } satisfies Browser);
    res.cookie('ss_mcp_device', nonce, { httpOnly: true, secure: base.protocol === 'https:', sameSite: 'lax', maxAge: (record.validUntil - seconds()) * 1000, path: '/device' });
    page(res, `<h1>Connect SocialSuite</h1><p>Connect <strong>${escape(client.client_name || 'this AI client')}</strong> to your workspace.</p><p>Check that your agent shows this connection code: <code>${escape(code.match(/.{1,4}/g)!.join('-'))}</code>. Approve only a connection you started.</p><p>Use your existing Agent API key. New keys default to Write for permitted edits and paid workflows; Read remains available for inspection. Connecting does not run workflows.</p><form method="post" action="/device/approve"><input type="hidden" name="nonce" value="${nonce}"><label>Agent API key<input type="password" name="apiKey" autocomplete="off" maxlength="1024"></label><button name="decision" value="approve">Connect this workspace</button><button name="decision" value="deny" formnovalidate>Cancel connection</button></form>`);
  });
  app.post('/device/approve', limit(20), form, async (req, res) => {
    const nonce = typeof req.body.nonce === 'string' ? req.body.nonce : '';
    const cookie = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('ss_mcp_device='))?.slice('ss_mcp_device='.length);
    if (!nonce || nonce !== cookie || req.headers.origin !== base.origin) { page(res, '<h1>Invalid connection request</h1><p>Restart sign-in from your agent.</p>', 403); return; }
    const browser = await store.get<Browser>('device-browser:' + nonce);
    const record = browser && await store.get<Device>('device:' + browser.device);
    if (!browser || !record || record.issuer !== base.origin || record.validUntil <= seconds()) { page(res, '<h1>Connection expired</h1><p>Restart sign-in from your agent.</p>', 400); return; }
    if (!['approve', 'deny'].includes(req.body.decision)) { page(res, '<h1>Invalid decision</h1>', 400); return; }
    const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (req.body.decision === 'approve') {
      try { if (!apiKey || apiKey.length > 1024) throw new Error(); await validateKey(apiKey); }
      catch { page(res, '<h1>Could not validate this key</h1><p>Go back and retry your existing Agent API key, or restart sign-in.</p>', 401); return; }
    }
    if (record.validUntil <= seconds()) { page(res, '<h1>Connection expired</h1><p>Restart sign-in from your agent.</p>', 400); return; }
    // The shared user-code claim serializes approval/denial across browsers.
    if (!await store.take('device-user:' + record.userCode)) { page(res, '<h1>Connection already completed</h1>', 400); return; }
    const result: Result = { expires: record.validUntil };
    if (req.body.decision === 'deny') result.denied = true;
    else {
      result.grant = random();
      await store.put('grant:' + result.grant, { apiKey, clientId: record.clientId, expires: seconds() + 30 * 86400 });
    }
    await store.put('device-result:' + browser.device, result);
    await store.remove('device-browser:' + nonce);
    res.clearCookie('ss_mcp_device', { path: '/device' });
    page(res, result.denied ? '<h1>Connection cancelled</h1><p>Your agent will be notified automatically.</p>' : '<h1>SocialSuite approved</h1><p>Your agent will finish connecting automatically. You can return to it now. You do not need to copy or paste any URL.</p>');
  });
  // Parse once, dispatch only the new grant, and leave the SDK's existing
  // authorization-code / refresh handlers and endpoint limits intact.
  const tokenLimit = limit(60);
  app.post('/token', form, (req, res, next) => {
    if (req.body?.grant_type !== DEVICE_GRANT) { next(); return; }
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache', 'Access-Control-Allow-Origin': '*' });
    tokenLimit(req, res, err => err ? next(err) : auth(req, res, err => err ? next(err) : void poll(req, res).catch(next)));
  });
  async function poll(req: Request, res: Response) {
    const client = clientOf(req);
    if (!client.grant_types?.includes(DEVICE_GRANT)) { error(res, 'unauthorized_client', 'Client does not support this grant.'); return; }
    if (!target(req, res)) return;
    const device = typeof req.body.device_code === 'string' && /^[A-Za-z0-9_-]{43}$/.test(req.body.device_code) ? req.body.device_code : '';
    const record = device ? await store.get<Device>('device:' + device) : undefined;
    if (!record || record.clientId !== client.client_id || record.issuer !== base.origin) { error(res, 'invalid_grant', 'Invalid device authorization.'); return; }
    if (record.validUntil <= seconds()) { error(res, 'expired_token', 'Connection expired. Restart sign-in.'); return; }
    if (await store.get('device-used:' + device)) { error(res, 'invalid_grant', 'Device authorization already used.'); return; }
    // A consumable poll ticket is a distributed mutex. Only its holder can
    // redeem a result or reschedule polling. A failed write fails closed.
    const ticket = await store.take<Poll>('device-poll:' + device);
    if (!ticket) { error(res, 'authorization_pending', 'Another poll is in progress. Wait for the polling interval.'); return; }
    if (ticket.next > seconds()) {
      ticket.interval += 5; ticket.next = seconds() + ticket.interval;
      await store.put('device-poll:' + device, ticket);
      error(res, 'slow_down', 'Increase the polling interval by five seconds.'); return;
    }
    const result = await store.get<Result>('device-result:' + device);
    if (record.validUntil <= seconds()) { error(res, 'expired_token', 'Connection expired. Restart sign-in.'); return; }
    if (!result) {
      ticket.next = seconds() + ticket.interval;
      await store.put('device-poll:' + device, ticket);
      error(res, 'authorization_pending', 'Waiting for browser approval.'); return;
    }
    await store.put('device-used:' + device, { expires: record.expires });
    await store.remove('device-result:' + device);
    if (result.denied) { error(res, 'access_denied', 'The user cancelled this connection.'); return; }
    if (!result.grant) { error(res, 'invalid_grant', 'Invalid authorization result.'); return; }
    res.json(await issue(client.client_id, result.grant));
  }
}
