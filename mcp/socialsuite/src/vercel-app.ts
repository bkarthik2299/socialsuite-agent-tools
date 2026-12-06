import { createHostedApp } from './hosted-app.js';
import { SupabaseCredentialStore } from './supabase-store.js';

const required = (name: string) => { const value = process.env[name]?.trim(); if (!value) throw new Error(`Missing ${name}`); return value; };
// Branch previews use Vercel's trusted system metadata so a new feature branch
// does not require hand-editing OAuth URLs. Production keeps its stable origin.
const publicUrl = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_BRANCH_URL
  ? `https://${process.env.VERCEL_BRANCH_URL}`
  : required('SOCIALSUITE_MCP_PUBLIC_URL');
// Retain each old issuer during a domain migration, including refresh flows.
// Preview URLs stay isolated from production aliases.
const publicUrls = [publicUrl, ...(process.env.VERCEL_ENV === 'production'
  ? process.env.SOCIALSUITE_MCP_ADDITIONAL_PUBLIC_URLS?.split(',').map(s => s.trim()).filter(Boolean) || []
  : [])];
const store = new SupabaseCredentialStore({
  url: required('SOCIALSUITE_MCP_STORAGE_URL'),
  publishableKey: required('SOCIALSUITE_MCP_STORAGE_PUBLISHABLE_KEY'),
  namespace: required('SOCIALSUITE_MCP_STORAGE_NAMESPACE'),
  storageKey: required('SOCIALSUITE_MCP_STORAGE_KEY'),
  encryptionKey: required('SOCIALSUITE_AUTH_ENCRYPTION_KEY'),
});

const app = createHostedApp({ publicUrls, store, rateLimiter: store.rateLimiter(), deploymentHostname: process.env.VERCEL_URL ? new URL(`https://${process.env.VERCEL_URL}`).hostname : undefined, allowedOrigins: process.env.SOCIALSUITE_MCP_ALLOWED_ORIGINS?.split(',').map(s => s.trim()).filter(Boolean) });
export default app;
