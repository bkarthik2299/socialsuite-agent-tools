import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod/v4';
import { callAgentApi, textResult } from './gateway.js';
import { readUpload, uploadInputSchema } from './upload-input.js';
import { mapGuide } from './brand-mapping.js';
import { makeBrief } from './brand-brief.js';

const id = z.string().uuid();
const guide = { guideId: id };
const kind = z.enum(['document', 'logo', 'reference']);
const paging = { limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(100000).optional() };
const file = { ...guide, kind, name: z.string().min(1).max(255), size: z.number().int().positive().max(20 * 1024 * 1024) };

export function registerBrand(server: McpServer) {
  const tool = (action: string, description: string, schema: Record<string, z.ZodType>, readOnly = false) =>
    server.registerTool(`socialsuite_${action}`, { description, inputSchema: schema,
      annotations: { readOnlyHint: readOnly, destructiveHint: action === 'delete_brand_document' },
    }, async input => textResult(await callAgentApi(action, input)));

  tool('research_brand_website', 'Review current website facts without editing the guide/assets. Costs one credit; require brand-guide-v2 and spending authorization. Inspect suggestions, then apply only requested fields with update_brand_guide and expectedUpdatedAt from get_brand_bundle. No automatic compilation or second research charge.', { ...guide, authorizeCredits: z.literal(true) });
  tool('compile_brand_knowledge', 'Explicitly replace saved AI knowledge, including manual edits, with a new compilation. Costs one credit. Requires authorization for credits and replacement. Normal guide edits and review reads do not require compilation.', { ...guide, authorizeCredits: z.literal(true), replaceSavedKnowledge: z.literal(true) });
  tool('prepare_brand_asset_upload', 'Prepare a signed upload for a logo/reference image (public brand-assets, max 10 MB) or supporting document (private brand-documents, max 20 MB). Upload bytes with returned mimeType, then complete_brand_asset_upload with the same guideId, kind, name, size and assetId. No AI read or credit spend. Prefer direct upload for large remote files.', file);
  tool('complete_brand_asset_upload', 'Register an uploaded brand file after checking its stored size/type and guide scope. Reuse the original assetId after an uncertain completion. Does not apply document suggestions or spend credits.', { ...file, assetId: id });
  tool('list_brand_documents', 'Read a guide’s private supporting document metadata and cached structured suggestions. Paginate with nextOffset. includeDownloadUrls returns temporary private links; do not share them publicly. Legacy inline documents stay downloadable in the app.', { ...guide, ...paging, includeDownloadUrls: z.boolean().optional() }, true);
  tool('read_brand_document', 'Extract brand suggestions from a registered private document. Costs one credit for a successful new read; cached review is free. Send client-extracted text and JPEG page images, not raw PDF/Office bytes or local paths. Suggestions do not edit fields. Apply selected fields separately. Keep private file contents out of logs and chat summaries.', {
    ...guide, documentId: id, authorizeCredits: z.literal(true), text: z.string().max(120000),
    images: z.array(z.string().regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/)).max(24)
      .refine(images => images.reduce((n, image) => n + image.length, 0) <= 8000000, 'Split large scanned documents'),
  });
  tool('delete_brand_document', 'Delete one private supporting document and its stored file. Require deletion authorization. Applied brand fields and saved AI knowledge remain. Deleting an attachment does not undo accepted suggestions.', { ...guide, documentId: id });
  tool('get_brand_field_history', 'Read previous field values for a scoped guide. Restore only selected fields through update_brand_guide using the current expectedUpdatedAt. History metadata is not a full guide replacement.', { ...guide, limit: z.number().int().min(1).max(100).optional() }, true);

  server.registerTool('socialsuite_upload_brand_asset', {
    description: 'Upload a brand logo/reference image or private supporting document from a local stdio path or remote fileName/dataBase64. Registers the stored asset without reading it with AI or spending credits. Prefer prepare/complete signed uploads for large remote files.',
    inputSchema: { ...guide, kind, ...uploadInputSchema }, annotations: { readOnlyHint: false },
  }, async input => {
    const { bytes, name } = await readUpload(input, (input.kind === 'document' ? 20 : 10) * 1024 * 1024);
    const prepared = await callAgentApi<{ signedUrl: string; assetId: string; mimeType: string }>('prepare_brand_asset_upload', { guideId: input.guideId, kind: input.kind, name, size: bytes.length });
    const response = await fetch(prepared.signedUrl, { method: 'PUT', headers: { 'Content-Type': prepared.mimeType, 'x-upsert': 'false' }, body: bytes });
    if (!response.ok) throw new Error(`Brand upload failed (${response.status}); asset was not registered.`);
    return textResult(await callAgentApi('complete_brand_asset_upload', { guideId: input.guideId, kind: input.kind, name, size: bytes.length, assetId: prepared.assetId }));
  });
  server.registerTool('socialsuite_get_brand_brief', {
    description: 'Read the current structured Brand Guide as the same Markdown brief exported by the app. Free; does not compile or overwrite saved AI knowledge. Includes document names, not private file contents or download links.',
    inputSchema: guide, annotations: { readOnlyHint: true },
  }, async ({ guideId }) => {
    const bundle = await callAgentApi<Record<string, any>>('get_brand_bundle', { guideId });
    const documents: unknown[] = [];
    let offset: number | null = 0;
    do {
      const page: { documents: unknown[]; nextOffset: number | null } = await callAgentApi('list_brand_documents', { guideId, offset, limit: 100 });
      documents.push(...page.documents);
      if (page.nextOffset !== null && page.nextOffset <= offset) throw new Error('Document pagination did not advance');
      offset = page.nextOffset;
    } while (offset !== null);
    const projects = bundle.guide.project_id ? (await callAgentApi<{ project: unknown }>('get_project_context', { projectId: bundle.guide.project_id })).project : null;
    const mapped = mapGuide({ row: bundle.guide, projects: projects ? [projects] : [], colors: bundle.colors, fonts: bundle.fonts, logos: bundle.logos, logoRules: bundle.logoRules, moodImages: bundle.moodImages, documents: documents.map((doc: any) => ({ ...doc, label: doc.name })), editable: false });
    return textResult({ guideId, updatedAt: bundle.guide.updated_at, markdown: makeBrief(mapped), savedKnowledge: bundle.knowledgeDocument, replacesSavedKnowledge: false });
  });
}
