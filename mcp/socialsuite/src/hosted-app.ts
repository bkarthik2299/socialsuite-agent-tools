import express, { type Request, type RequestHandler } from 'express';
import { createRemoteApp } from './remote.js';
import { SocialSuiteOAuth } from './oauth.js';
import type { CredentialStore } from './auth-store.js';

/** Each explicitly configured origin retains its own OAuth discovery and URLs.
 * Never redirect MCP POSTs or infer an issuer from an untrusted Host header. */
export function createHostedApp(options: {
  publicUrls: string[];
  deploymentHostname?: string;
  store: CredentialStore & { ping(): Promise<void>; rateLimitKey?(req: Request): string };
  rateLimiter: RequestHandler;
  allowedOrigins?: string[];
}) {
  if (!options.publicUrls.length) throw new Error('At least one public URL is required.');
  const origins = new Map<string, ReturnType<typeof createRemoteApp>>();
  for (const [index, publicUrl] of options.publicUrls.entries()) {
    const base = new URL(publicUrl);
    if (origins.has(base.hostname)) throw new Error('Public URLs must use distinct hostnames.');
    const app = createRemoteApp({
      publicUrl,
      oauth: new SocialSuiteOAuth(options.store, base, { rateLimitKey: options.store.rateLimitKey?.bind(options.store) }),
      rateLimiter: options.rateLimiter,
      allowedOrigins: options.allowedOrigins,
      allowedHosts: index === 0 && options.deploymentHostname ? [options.deploymentHostname] : [],
    });
    app.get('/readyz', async (_req, res) => {
      try { await options.store.ping(); res.json({ ready: true }); }
      catch { res.status(503).json({ ready: false }); }
    });
    origins.set(base.hostname, app);
  }
  const primary = origins.values().next().value!;
  if (options.deploymentHostname && !origins.has(options.deploymentHostname)) {
    origins.set(options.deploymentHostname, primary);
  }
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const target = origins.get(req.hostname);
    if (!target) { res.status(403).json({ error: 'Host not allowed.' }); return; }
    target(req, res, next);
  });
  return app;
}
