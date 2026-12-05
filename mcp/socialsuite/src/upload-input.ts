import { readFile, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';
import { z } from 'zod/v4';
import { requestContext } from './request-context.js';

export const uploadInputSchema = {
  filePath: z.string().min(1).optional().describe('Local stdio only: absolute path on the client machine. Remote clients must send dataBase64 and fileName.'),
  fileName: z.string().min(1).max(255).optional(),
  dataBase64: z.string().max(14 * 1024 * 1024).optional().describe('Remote upload: raw standard base64 file contents, without a data URL prefix. Alternatively use a prepare upload tool and PUT the bytes directly.'),
};

export async function readUpload(input: { filePath?: string; fileName?: string; dataBase64?: string }, maxBytes: number, imageOnly = false) {
  let bytes: Buffer;
  let name: string;
  if (input.dataBase64 !== undefined) {
    if (input.filePath || !input.fileName || /[\\/\x00-\x1f]/.test(input.fileName)) throw new Error('Send fileName and dataBase64 together, without filePath.');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.dataBase64)) throw new Error('Invalid standard base64 file contents.');
    bytes = Buffer.from(input.dataBase64, 'base64');
    name = input.fileName;
  } else {
    if (requestContext.getStore()?.remote) throw new Error('Remote MCP cannot read local paths. Send fileName and dataBase64, or use a signed upload tool and upload bytes from your client.');
    if (!input.filePath || !isAbsolute(input.filePath)) throw new Error('filePath must be absolute on the MCP server machine.');
    const info = await stat(input.filePath);
    if (!info.isFile() || info.size <= 0 || info.size > maxBytes) throw new Error(`Choose a nonempty file up to ${maxBytes} bytes.`);
    bytes = await readFile(input.filePath);
    name = basename(input.filePath);
  }
  if (!bytes.length || bytes.length > maxBytes) throw new Error(`Choose a nonempty file up to ${maxBytes} bytes.`);
  const mimeType = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' } as Record<string, string>)[extname(name).toLowerCase()];
  if (imageOnly && !mimeType) throw new Error('Choose a PNG, JPG or WebP image.');
  return { bytes, name, mimeType: mimeType || 'application/octet-stream' };
}
