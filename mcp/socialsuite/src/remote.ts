import express, { type RequestHandler, type ErrorRequestHandler } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { hostHeaderValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { createSocialSuiteServer } from './server.js';
import { requestContext } from './request-context.js';
import { AgentApiError } from './gateway.js';
import { SocialSuiteOAuth, validateApiKey } from './oauth.js';
import { InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { connectorVersion, skillVersion } from './guide-content.js';
import { rateLimit } from 'express-rate-limit';

export type RemoteOptions = { publicUrl: string; oauth?: SocialSuiteOAuth; allowedOrigins?: string[]; allowedHosts?: string[]; rateLimiter?: RequestHandler };

export function createRemoteApp(options: RemoteOptions) {
  const base = new URL(options.publicUrl);
  if (base.username || base.password || base.pathname !== '/' || base.search || base.hash || !(base.protocol === 'https:' || (base.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)))) throw new Error('Public URL must be an HTTPS origin (HTTP loopback is allowed for tests).');
  const app = express();
  app.disable('x-powered-by');
  app.use(hostHeaderValidation([base.hostname, ...(options.allowedHosts || [])]));
  app.use((_req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); next(); });
  // Production injects a distributed limiter. The default is for the local
  // single-process server, including API-key validation and consent attempts.
  if (process.env.VERCEL && !options.rateLimiter) throw new Error('Vercel requires a shared distributed rate limiter.');
  app.use(options.rateLimiter || rateLimit({ windowMs: 60000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));
  const origins = new Set([base.origin, ...(options.allowedOrigins || [])]);
  app.use('/mcp', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !origins.has(origin)) { res.status(403).json({ error: 'Origin not allowed.' }); return; }
    if (origin) { res.set({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate' }); }
    if (req.method === 'OPTIONS') {
      res.set({ 'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID' }).status(204).end(); return;
    }
    next();
  });
  options.oauth?.install(app);
  app.get('/healthz', (_req, res) => res.json({ status: 'ok', connectorVersion, skillVersion, transport: 'streamable-http', oauth: Boolean(options.oauth) }));
  app.get('/', (_req, res) => res.type('text').send('SocialSuite remote MCP. Connect your MCP client to /mcp. Health: /healthz.'));
  const authenticate: RequestHandler = async (req, res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
    const unauthorized = () => {
      const metadata = new URL('/.well-known/oauth-protected-resource/mcp', base);
      res.set('WWW-Authenticate', options.oauth ? `Bearer resource_metadata="${metadata.href}"` : 'Bearer realm="SocialSuite"').status(401).json({ error: 'Connect SocialSuite using OAuth or a valid Agent API key.' });
    };
    if (!token || token.length > 2048) { unauthorized(); return; }
    try {
      // OAuth tokens are never passed through to the upstream Agent API.
      const apiKey = token.startsWith('ssm_') ? (await options.oauth?.credential(token))?.apiKey : token;
      if (!apiKey) { unauthorized(); return; }
      await validateApiKey(apiKey);
      res.locals.socialsuiteApiKey = apiKey;
      next();
    } catch (error) {
      if (error instanceof InvalidTokenError || (error instanceof AgentApiError && [401, 403].includes(error.status))) { unauthorized(); }
      else { res.status(503).json({ error: 'SocialSuite authentication service is temporarily unavailable.' }); }
    }
  };
  app.post('/mcp', authenticate, express.json({ limit: '24mb' }), async (req, res) => {
    const server = createSocialSuiteServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void server.close().catch(() => {}); });
    try {
      // Establish context after body parsing. Slow request-body events can run
      // on async resources created before authentication, outside its context.
      await requestContext.run({ apiKey: res.locals.socialsuiteApiKey, remote: true }, async () => {
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
      });
    } catch {
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'MCP request failed.' } });
    }
  });
  app.all('/mcp', authenticate, (_req, res) => res.set('Allow', 'POST, OPTIONS').status(405).json({ error: 'This stateless MCP endpoint accepts POST. No persistent event stream or session deletion is required.' }));
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.headersSent) return;
    const status = error?.type === 'entity.too.large' ? 413 : error instanceof SyntaxError ? 400 : 500;
    res.status(status).json({ error: status === 413 ? 'Request too large. Use direct signed uploads for files.' : status === 400 ? 'Invalid JSON request.' : 'Request failed.' });
  };
  app.use(errors);
  return app;
}
