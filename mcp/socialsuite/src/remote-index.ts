#!/usr/bin/env node
import { createRemoteApp } from './remote.js';
import { AuthStore } from './auth-store.js';
import { SocialSuiteOAuth } from './oauth.js';

const publicUrl = process.env.SOCIALSUITE_MCP_PUBLIC_URL || 'http://127.0.0.1:3000';
const directory = process.env.SOCIALSUITE_AUTH_DIRECTORY;
const oauth = directory ? new SocialSuiteOAuth(new AuthStore(directory, process.env.SOCIALSUITE_AUTH_ENCRYPTION_KEY || ''), new URL(publicUrl)) : undefined;
const app = createRemoteApp({ publicUrl, oauth, allowedOrigins: process.env.SOCIALSUITE_MCP_ALLOWED_ORIGINS?.split(',').map(s => s.trim()).filter(Boolean) });
const server = app.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => console.error('SocialSuite HTTP MCP listening.'));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(); setTimeout(() => process.exit(1), 260000).unref(); });
