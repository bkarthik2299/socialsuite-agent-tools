import { createHash, createHmac, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import type { CredentialStore } from './auth-store.js';

export type SupabaseStoreOptions = { url: string; publishableKey: string; storageKey: string; encryptionKey: string; namespace: string };

/** Narrow RPC access only: no service-role key and no access to app tables. */
export class SupabaseCredentialStore implements CredentialStore {
  private endpoint: string;
  private key: Buffer;
  constructor(private options: SupabaseStoreOptions) {
    const url = new URL(options.url);
    if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('Supabase storage requires HTTPS.');
    if (!/^[a-f0-9]{64}$/i.test(options.encryptionKey) || !/^[a-f0-9]{64}$/i.test(options.storageKey) || !/^[a-z0-9_-]{1,64}$/.test(options.namespace) || !options.publishableKey) throw new Error('Invalid Supabase MCP storage configuration.');
    this.endpoint = new URL('/rest/v1/rpc/socialsuite_mcp_storage', url).href;
    this.key = Buffer.from(options.encryptionKey, 'hex');
  }
  private hash(id: string) { return createHash('sha256').update(id).digest('hex'); }
  private encode(id: string, value: unknown) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(`${this.options.namespace}:${id}`));
    const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
  }
  private decode<T>(id: string, value: string): T {
    const bytes = Buffer.from(value, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(`${this.options.namespace}:${id}`));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
  }
  private async rpc(operation: string, id?: string, value?: string, expiry?: string): Promise<unknown> {
    const response = await fetch(this.endpoint, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { apikey: this.options.publishableKey, 'x-socialsuite-mcp-storage-key': this.options.storageKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, environment: this.options.namespace, record_key: id ? this.hash(id) : null, record_value: value ?? null, record_expiry: expiry ?? null }),
    });
    if (!response.ok) throw new Error(`MCP credential storage unavailable (${response.status}).`);
    return response.json();
  }
  async ping() { await this.rpc('ping'); }
  async put(id: string, value: unknown) {
    const expiry = (value as { expires?: number })?.expires ?? Math.floor(Date.now() / 1000) + 90 * 86400;
    await this.rpc('put', id, this.encode(id, value), new Date(expiry * 1000).toISOString());
  }
  async get<T>(id: string): Promise<T | undefined> {
    const value = await this.rpc('get', id);
    return typeof value === 'string' ? this.decode<T>(id, value) : undefined;
  }
  async take<T>(id: string): Promise<T | undefined> {
    const value = await this.rpc('take', id);
    return typeof value === 'string' ? this.decode<T>(id, value) : undefined;
  }
  async remove(id: string) { await this.rpc('remove', id); }
  /** Platform-provided IP only in Vercel; raw IP addresses are never persisted. */
  rateLimitKey(req: Request) {
    const forwarded = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] : undefined;
    const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket.remoteAddress || 'unknown';
    return createHmac('sha256', this.key).update(ipKeyGenerator(ip)).digest('hex');
  }
  rateLimiter(): RequestHandler {
    return async (req, res, next) => {
      const id = this.rateLimitKey(req);
      try {
        const result = await this.rpc('rate', 'ip:' + id) as { allowed: boolean };
        if (!result.allowed) { res.set('Retry-After', '60').status(429).json({ error: 'Too many requests. Retry after one minute.' }); return; }
        next();
      } catch { res.status(503).json({ error: 'MCP access service is temporarily unavailable.' }); }
    };
  }
}
