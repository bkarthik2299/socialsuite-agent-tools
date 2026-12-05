import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, open } from 'node:fs/promises';
import { resolve, join } from 'node:path';

export interface CredentialStore {
  put(id: string, value: unknown): Promise<void>;
  get<T>(id: string): Promise<T | undefined>;
  take<T>(id: string): Promise<T | undefined>;
  remove(id: string): Promise<void>;
}

/** Local development only. Hosted serverless deployments must use a shared atomic store. */
export class AuthStore implements CredentialStore {
  private key: Buffer;
  private directory: string;
  constructor(directory: string, encryptionKey: string) {
    if (!/^[a-fA-F0-9]{64}$/.test(encryptionKey)) throw new Error('SOCIALSUITE_AUTH_ENCRYPTION_KEY must be 32 random bytes encoded as 64 hex characters.');
    this.key = Buffer.from(encryptionKey, 'hex');
    this.directory = resolve(directory);
  }
  private path(id: string) { return join(this.directory, createHash('sha256').update(id).digest('hex') + '.json'); }
  private decode<T>(raw: string): T {
    const data = Buffer.from(raw, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
  }
  async put(id: string, value: unknown) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    const temp = this.path(id) + '.' + randomBytes(16).toString('hex');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(temp, Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64'), { flag: 'wx', mode: 0o600 });
    await rename(temp, this.path(id));
  }
  async get<T>(id: string): Promise<T | undefined> {
    try { return this.decode<T>(await readFile(this.path(id), 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  }
  async take<T>(id: string): Promise<T | undefined> {
    // Exclusive creation is reliable across Windows and POSIX. A crashed dev
    // process leaves a lock (fail closed) rather than allowing code replay.
    let lock;
    try { lock = await open(this.path(id) + '.lock', 'wx', 0o600); }
    catch (error) { if (['ENOENT', 'EEXIST'].includes((error as NodeJS.ErrnoException).code || '')) return undefined; throw error; }
    try {
      const value = await this.get<T>(id);
      if (value !== undefined) await this.remove(id);
      return value;
    } finally { await lock.close(); await unlink(this.path(id) + '.lock'); }
  }
  async remove(id: string) { await unlink(this.path(id)).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}
