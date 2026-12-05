import { createRemoteApp } from './remote.js';
import { SupabaseCredentialStore } from './supabase-store.js';
import { SocialSuiteOAuth } from './oauth.js';

const required = (name: string) => { const value = process.env[name]?.trim(); if (!value) throw new Error(`Missing ${name}`); return value; };
// Branch previews use Vercel's trusted system metadata so a new feature branch
// does not require hand-editing OAuth URLs. Production keeps its stable origin.
const publicUrl = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_BRANCH_URL
  ? `https://${process.env.VERCEL_BRANCH_URL}`
  : required('SOCIALSUITE_MCP_PUBLIC_URL');
const store = new SupabaseCredentialStore({
  url: required('SOCIALSUITE_MCP_STORAGE_URL'),
  publishableKey: required('SOCIALSUITE_MCP_STORAGE_PUBLISHABLE_KEY'),
  namespace: required('SOCIALSUITE_MCP_STORAGE_NAMESPACE'),
  storageKey: required('SOCIALSUITE_MCP_STORAGE_KEY'),
  encryptionKey: required('SOCIALSUITE_AUTH_ENCRYPTION_KEY'),
});

const app = createRemoteApp({ publicUrl, oauth: new SocialSuiteOAuth(store, new URL(publicUrl)), rateLimiter: store.rateLimiter(), allowedHosts: process.env.VERCEL_URL ? [new URL(`https://${process.env.VERCEL_URL}`).hostname] : [], allowedOrigins: process.env.SOCIALSUITE_MCP_ALLOWED_ORIGINS?.split(',').map(s => s.trim()).filter(Boolean) });
app.get('/readyz', async (_req, res) => { try { await store.ping(); res.json({ ready: true }); } catch { res.status(503).json({ ready: false }); } });
export default app;
