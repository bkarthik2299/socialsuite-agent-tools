import { randomBytes } from 'node:crypto';
import type { Response, Request, Express } from 'express';
import express from 'express';
import type { OAuthServerProvider, AuthorizationParams } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { OAuthClientInformationFull, OAuthTokens, OAuthTokenRevocationRequest } from '@modelcontextprotocol/sdk/shared/auth.js';
import { InvalidGrantError, InvalidTokenError, InvalidScopeError, InvalidTargetError, ServerError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js';
import type { CredentialStore } from './auth-store.js';
import { callAgentApi, AgentApiError } from './gateway.js';
import { requestContext } from './request-context.js';
import { installDeviceAuthorization } from './device-auth.js';

const random = () => randomBytes(32).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
type Pending = { clientId: string; redirectUri: string; codeChallenge: string; state?: string; expires: number };
type Code = Pending & { grant: string };
type Grant = { clientId: string; apiKey: string; expires: number };
type Token = { clientId: string; grant: string; expires: number };

export async function validateApiKey(apiKey: string) {
  try { return await requestContext.run({ apiKey, remote: true }, () => callAgentApi('whoami')); }
  catch (error) {
    // Older Agent API versions classify "Invalid ... API key" as HTTP 400
    // before their authentication error mapping. Normalize only those exact
    // authentication messages; other 400s and outages must remain failures.
    if (error instanceof AgentApiError && error.status === 400 && /^(?:Invalid (?:or revoked )?SocialSuite API key|SocialSuite API key (?:is required|has expired))$/i.test(error.message)) {
      throw new AgentApiError('SocialSuite API key is no longer authorized.', 401);
    }
    throw error;
  }
}

export class SocialSuiteOAuth implements OAuthServerProvider {
  constructor(private store: CredentialStore, readonly baseUrl: URL, private options: { rateLimitKey?: (req: Request) => string } = {}) {}
  get resource() { return new URL('/mcp', this.baseUrl); }
  clientsStore = {
    getClient: (id: string) => this.store.get<OAuthClientInformationFull>('client:' + id),
    registerClient: async (client: Omit<OAuthClientInformationFull, 'client_id' | 'client_id_issued_at'>) => {
      for (const uri of client.redirect_uris) {
        const url = new URL(uri);
        if (url.username || url.password || url.hash || !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new InvalidGrantError('Redirects require HTTPS or a loopback HTTP address.');
      }
      const result = { ...client, client_id: random(), client_id_issued_at: now() };
      await this.store.put('client:' + result.client_id, result);
      return result;
    },
  };
  private target(resource?: URL) { if (resource && resource.href !== this.resource.href) throw new InvalidTargetError('Unexpected resource.'); }
  private scopes(scopes?: string[]) { if (scopes?.some(s => s !== 'mcp')) throw new InvalidScopeError('Only the mcp scope is supported. Workspace permissions are limited by the connected API key.'); }
  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response) {
    this.target(params.resource); this.scopes(params.scopes);
    const pending = random();
    await this.store.put('pending:' + pending, { clientId: client.client_id, redirectUri: params.redirectUri, codeChallenge: params.codeChallenge, state: params.state, expires: now() + 600 } satisfies Pending);
    res.cookie('ss_mcp_consent', pending, { httpOnly: true, secure: this.baseUrl.protocol === 'https:', sameSite: 'lax', maxAge: 600000, path: '/consent' });
    // no-referrer turns a browser navigation POST's Origin into "null" and
    // breaks the strict CSRF check below. same-origin preserves this form's
    // Origin while suppressing referrers to the client's external callback.
    // Chromium applies form-action to the 303 redirect chain too. Allow only
    // the registered, SDK-validated callback origin alongside this server.
    // URL.origin cannot inject CSP directives or carry callback query secrets.
    const callbackOrigin = new URL(params.redirectUri).origin;
    res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${callbackOrigin}; frame-ancestors 'none'; base-uri 'none'`, 'Referrer-Policy': 'same-origin' });
    res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Connect SocialSuite</title><style>body{font:16px system-ui;max-width:520px;margin:64px auto;padding:24px;color:#172033}input,button{display:block;box-sizing:border-box;width:100%;padding:12px;margin:16px 0}button{background:#244cc7;color:white;border:0;border-radius:8px}</style><h1>Connect SocialSuite</h1><p>Connect <strong>${escape(client.client_name || 'this AI client')}</strong> to the workspace and permissions of your SocialSuite Agent API key.</p><p>Return address: ${escape(new URL(params.redirectUri).origin)}</p><p>Create or copy your key in SocialSuite → My Account → Agent API Keys. A read key allows inspection; a write key also allows permitted edits and paid workflows. Connecting does not run those workflows.</p><form method="post" action="/consent"><input type="hidden" name="pending" value="${pending}"><label>Agent API key<input type="password" name="apiKey" required autocomplete="off" maxlength="1024"></label><button type="submit">Connect this workspace</button></form><p>Close this page to cancel. Revoke the API key in SocialSuite to disconnect its access.</p></html>`);
  }
  install(app: Express) {
    installDeviceAuthorization(app, this, this.store, validateApiKey, (client, grant) => this.issue(client, grant), this.options.rateLimitKey);
    // Keep the SDK's endpoint-specific limits, but use the same trusted client
    // identity as the distributed limiter on a hosted reverse proxy.
    const limits = this.options.rateLimitKey ? { rateLimit: { keyGenerator: this.options.rateLimitKey } } : undefined;
    app.use(mcpAuthRouter({ provider: this, issuerUrl: this.baseUrl, resourceServerUrl: this.resource, scopesSupported: ['mcp'], resourceName: 'SocialSuite', authorizationOptions: limits, clientRegistrationOptions: limits, tokenOptions: limits, revocationOptions: limits }));
    app.post('/consent', express.urlencoded({ extended: false, limit: '4kb' }), async (req: Request, res: Response) => {
      res.set('Cache-Control', 'no-store');
      const pending = typeof req.body.pending === 'string' ? req.body.pending : '';
      const cookie = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('ss_mcp_consent='))?.slice('ss_mcp_consent='.length);
      if (!pending || cookie !== pending || req.headers.origin !== this.baseUrl.origin) { res.status(403).send('Invalid consent request. Restart the connection from your AI client.'); return; }
      const record = await this.store.get<Pending>('pending:' + pending);
      if (!record || record.expires <= now()) { res.status(400).send('Connection expired. Restart from your AI client.'); return; }
      const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
      try { if (!apiKey || apiKey.length > 1024) throw new Error(); await validateApiKey(apiKey); }
      catch { res.status(401).send('Could not validate this API key. Go back and retry, or restart the connection.'); return; }
      const consumed = await this.store.take<Pending>('pending:' + pending);
      if (!consumed) { res.status(400).send('Connection already completed. Restart from your AI client.'); return; }
      const grant = random(), code = random();
      await this.store.put('grant:' + grant, { apiKey, clientId: record.clientId, expires: now() + 30 * 86400 } satisfies Grant);
      await this.store.put('code:' + code, { ...record, grant, expires: now() + 120 } satisfies Code);
      const redirect = new URL(record.redirectUri);
      redirect.searchParams.set('code', code);
      if (record.state !== undefined) redirect.searchParams.set('state', record.state);
      res.clearCookie('ss_mcp_consent', { path: '/consent' });
      res.redirect(303, redirect.href);
    });
  }
  private async code(client: OAuthClientInformationFull, code: string) {
    const value = await this.store.get<Code>('code:' + code);
    if (!value || value.clientId !== client.client_id || value.expires <= now()) throw new InvalidGrantError('Invalid or expired authorization code.');
    return value;
  }
  async challengeForAuthorizationCode(client: OAuthClientInformationFull, code: string) { return (await this.code(client, code)).codeChallenge; }
  private async issue(clientId: string, grant: string): Promise<OAuthTokens> {
    const access = 'ssm_at_' + random(), refresh = 'ssm_rt_' + random();
    await this.store.put('access:' + access, { clientId, grant, expires: now() + 3600 } satisfies Token);
    await this.store.put('refresh:' + refresh, { clientId, grant, expires: now() + 30 * 86400 } satisfies Token);
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600, scope: 'mcp' };
  }
  async exchangeAuthorizationCode(client: OAuthClientInformationFull, code: string, _verifier?: string, redirectUri?: string, resource?: URL) {
    this.target(resource);
    const value = await this.code(client, code);
    if (redirectUri !== value.redirectUri) throw new InvalidGrantError('Redirect URI does not match.');
    if (!await this.store.take('code:' + code)) throw new InvalidGrantError('Authorization code already used.');
    return this.issue(client.client_id, value.grant);
  }
  async exchangeRefreshToken(client: OAuthClientInformationFull, token: string, scopes?: string[], resource?: URL) {
    this.target(resource); this.scopes(scopes);
    const value = await this.store.get<Token>('refresh:' + token);
    if (!value || value.clientId !== client.client_id || value.expires <= now()) throw new InvalidGrantError('Invalid refresh token.');
    const grant = await this.store.get<Grant>('grant:' + value.grant);
    if (!grant || grant.expires <= now()) throw new InvalidGrantError('Connection expired. Reconnect SocialSuite.');
    try { await validateApiKey(grant.apiKey); }
    catch (error) {
      if (error instanceof AgentApiError && [401, 403].includes(error.status)) throw new InvalidGrantError('The connected API key is no longer authorized. Reconnect SocialSuite.');
      // A temporary upstream failure must not consume the refresh token or
      // tell clients their durable authorization has permanently expired.
      throw new ServerError('SocialSuite authentication is temporarily unavailable.');
    }
    if (!await this.store.take('refresh:' + token)) throw new InvalidGrantError('Refresh token already used.');
    return this.issue(client.client_id, value.grant);
  }
  async credential(token: string) {
    const value = await this.store.get<Token>('access:' + token);
    if (!value || value.expires <= now()) throw new InvalidTokenError('Invalid or expired access token.');
    const grant = await this.store.get<Grant>('grant:' + value.grant);
    if (!grant || grant.clientId !== value.clientId || grant.expires <= now()) throw new InvalidTokenError('Connection expired or revoked.');
    return { value, apiKey: grant.apiKey };
  }
  async verifyAccessToken(token: string) {
    const { value } = await this.credential(token);
    return { token, clientId: value.clientId, scopes: ['mcp'], expiresAt: value.expires, resource: this.resource };
  }
  async revokeToken(client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest) {
    for (const kind of ['access:', 'refresh:']) {
      const record = await this.store.get<Token>(kind + request.token);
      if (record?.clientId === client.client_id) { await this.store.remove('grant:' + record.grant); await this.store.remove(kind + request.token); }
    }
  }
}
