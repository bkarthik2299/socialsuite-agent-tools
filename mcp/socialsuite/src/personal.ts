import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod/v4';
import { callAgentApi, textResult } from './gateway.js';
import { readUpload, uploadInputSchema } from './upload-input.js';

const id = z.string().uuid();
const paging = { limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(100000).optional() };
export function registerPersonal(server: McpServer) {
  const tool = (action: string, description: string, schema: Record<string, z.ZodType>, readOnly = false) =>
    server.registerTool(`socialsuite_${action}`, { description, inputSchema: schema,
      annotations: { readOnlyHint: readOnly, destructiveHint: false },
    }, async input => textResult(await callAgentApi(action, input)));
  tool('list_note_pins', 'Read the key owner’s personal pinned note IDs in the key workspace. Follow nextOffset. Does not change shared notes or imply update-time note ordering.', paging, true);
  tool('set_note_pinned', 'Pin/unpin an accessible note for the key owner only. Requires a write key; viewers may change their own pins without editing shared content.', { noteId: id, pinned: z.boolean() });
  tool('list_notifications', 'Read the key owner’s inbox in the key workspace. The browser may show other workspaces too; this key cannot. Follow nextOffset. Task-comment read markers are separate.', { ...paging, unreadOnly: z.boolean().optional() }, true);
  tool('mark_notifications_read', 'Mark selected inbox items read for the key owner and key workspace only. Requires a write key; viewers may mark their own notifications. Returns actual markedIds. Does not mark task comments read.', { ids: z.array(id).min(1).max(100) });
  tool('get_credit_activity', 'Read monthly AI credit usage, pending holds, daily totals and itemized receipts with actor attribution through the same membership-checked Activity log RPC as the app. Read-only; month is the first UTC day (YYYY-MM-01), page is zero-based with 25 entries. These are SocialSuite credits, separate from provider SEO quota.', { month: z.iso.date().refine(value => value.endsWith('-01'), 'Use YYYY-MM-01'), page: z.number().int().min(0).max(10000).optional() }, true);
  tool('prepare_note_image_upload', 'Prepare a private Notes image upload (max 10 MB). PUT bytes with the declared MIME type, then use the returned note-image: reference in an intentional BlockNote image edit. Does not edit note content. Preserve current document blocks and avoid replacing a live co-editing session.', { noteId: id, mimeType: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']), size: z.number().int().positive().max(10 * 1024 * 1024) });
  tool('list_note_images', 'Read temporary signed URLs for private note-image: references actually present in this accessible note. Free; preserve the stable references in note content rather than saving expiring URLs.', { noteId: id }, true);
  server.registerTool('socialsuite_upload_note_image', {
    description: 'Upload a private Notes PNG/JPEG/GIF/WebP/AVIF image from a local stdio path or remote fileName/dataBase64, max 10 MB. Returns a stable note-image: reference. Does not overwrite the BlockNote document or insert a block.',
    inputSchema: { noteId: id, ...uploadInputSchema }, annotations: { readOnlyHint: false, destructiveHint: false },
  }, async input => {
    const { bytes, name } = await readUpload(input, 10 * 1024 * 1024);
    const extension = name.split('.').pop()?.toLowerCase() || '';
    const mimeType = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' } as Record<string, string>)[extension];
    if (!mimeType) throw new Error('Choose a supported Notes image');
    const prepared = await callAgentApi<{ signedUrl: string; reference: string }>('prepare_note_image_upload', { noteId: input.noteId, mimeType, size: bytes.length });
    const result = await fetch(prepared.signedUrl, { method: 'PUT', headers: { 'Content-Type': mimeType, 'x-upsert': 'false' }, body: bytes });
    if (!result.ok) throw new Error(`Notes upload failed (${result.status}); note content was unchanged.`);
    return textResult({ reference: prepared.reference });
  });
}
