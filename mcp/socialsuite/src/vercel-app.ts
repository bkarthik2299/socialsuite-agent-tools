import { createRemoteApp } from './remote.js';
import { SupabaseCredentialStore } from './supabase-store.js';
import { SocialSuiteOAuth } from './oauth.js';

const required = (name: string) => { const value = process.env[name]?.trim(); if (!value) throw new Error(`Missing ${name}`); return value; };
const publicUrl = required('SOCIALSUITE_MCP_PUBLIC_URL');
const store = new SupabaseCredentialStore({
  url: required('SOCIALSUITE_MCP_STORAGE_URL'),
  publishableKey: required('SOCIALSUITE_MCP_STORAGE_PUBLISHABLE_KEY'),
  namespace: required('SOCIALSUITE_MCP_STORAGE_NAMESPACE'),
  storageKey: required('SOCIALSUITE_MCP_STORAGE_KEY'),
  encryptionKey: required('SOCIALSUITE_AUTH_ENCRYPTION_KEY'),
});

const app = createRemoteApp({ publicUrl, oauth: new SocialSuiteOAuth(store, new URL(publicUrl)), rateLimiter: store.rateLimiter(), allowedOrigins: process.env.SOCIALSUITE_MCP_ALLOWED_ORIGINS?.split(',').map(s => s.trim()).filter(Boolean) });
app.get('/readyz', async (_req, res) => { try { await store.ping(); res.json({ ready: true }); } catch { res.status(503).json({ ready: false }); } });
export default app;
