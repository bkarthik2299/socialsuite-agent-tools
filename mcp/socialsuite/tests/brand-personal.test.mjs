import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('Brand Guide and personal workflows validate spending, preserve private files and render the current brief', async () => {
  const guideId = '10000000-0000-4000-8000-000000000001';
  const documentId = '10000000-0000-4000-8000-000000000002';
  const calls = [];
  const uploads = [];
  const savedKnowledge = { markdown: 'Hand-authored saved knowledge', manual_edit: true };
  const http = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'PUT') { uploads.push({ type: req.headers['content-type'], bytes: Buffer.concat(chunks).toString() }); res.end('{}'); return; }
    const body = JSON.parse(Buffer.concat(chunks).toString()); calls.push(body);
    const result = body.action === 'get_brand_bundle' ? {
      guide: { id: guideId, brand_name: 'Current Brand', elevator_pitch: 'Current offering', custom_sections: [], updated_at: 'v1' },
      colors: [], fonts: [], logos: [], logoRules: [], moodImages: [], knowledgeDocument: savedKnowledge,
    } : body.action === 'list_brand_documents' ? { documents: [{ id: documentId, name: 'private.pdf' }], nextOffset: null }
      : body.action === 'prepare_brand_asset_upload' ? { signedUrl: `http://127.0.0.1:${http.address().port}/upload`, assetId: documentId, mimeType: 'application/pdf' }
      : body.action === 'prepare_note_image_upload' ? { signedUrl: `http://127.0.0.1:${http.address().port}/upload`, reference: 'note-image:note/file.gif' }
      : { accepted: true };
    res.end(JSON.stringify({ result }));
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const client = new Client({ name: 'brand-personal-test', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/api-key-index.js'], env: {
      ...process.env, SOCIALSUITE_API_KEY: 'ss_write_brand_fixture', SOCIALSUITE_AGENT_API_URL: `http://127.0.0.1:${http.address().port}`,
    } }));
    const { tools } = await client.listTools();
    for (const name of ['get_brand_brief', 'list_brand_documents', 'get_brand_field_history', 'list_note_pins', 'list_notifications', 'get_notification_settings', 'get_credit_activity', 'list_note_images']) {
      assert.equal(tools.find(t => t.name === `socialsuite_${name}`).annotations.readOnlyHint, true);
    }
    for (const [name, args] of [
      ['research_brand_website', { guideId }], ['compile_brand_knowledge', { guideId, authorizeCredits: true }],
      ['read_brand_document', { guideId, documentId, authorizeCredits: true, text: 'Facts', images: ['https://untrusted.example/image.jpg'] }],
      ['set_notification_preference', {kind:'security',channel:'email',enabled:false}],
      ['set_notification_preference', {kind:'channels',channel:'in_app',enabled:'false'}],
      ['request_review_email', {feedId:guideId,reviewerId:documentId}],
      ['request_review_email', {feedId:guideId,reviewerId:documentId,confirm:false}],
      ['get_credit_activity', { month: '2026-12-13' }],
    ]) assert.equal((await client.callTool({ name: `socialsuite_${name}`, arguments: args })).isError, true);
    assert.equal(calls.length, 0, 'Invalid/unauthorized requests must not reach the backend');
    const brief = await client.callTool({ name: 'socialsuite_get_brand_brief', arguments: { guideId } });
    assert.ok(!brief.isError, brief.content[0].text);
    const result = JSON.parse(brief.content[0].text);
    assert.match(result.markdown, /Current Brand/);
    assert.match(result.markdown, /Current offering/);
    assert.match(result.markdown, /private.pdf/);
    assert.deepEqual(result.savedKnowledge, savedKnowledge);
    assert.equal(result.replacesSavedKnowledge, false);
    assert.deepEqual(calls.map(c => c.action), ['get_brand_bundle', 'list_brand_documents']);
    const upload = await client.callTool({ name: 'socialsuite_upload_brand_asset', arguments: { guideId, kind: 'document', fileName: 'private.pdf', dataBase64: Buffer.from('PDF fixture').toString('base64') } });
    assert.ok(!upload.isError, upload.content[0].text);
    assert.deepEqual(calls.at(-1), { action: 'complete_brand_asset_upload', input: { guideId, kind: 'document', name: 'private.pdf', size: 11, assetId: documentId } });
    assert.deepEqual(uploads[0], { type: 'application/pdf', bytes: 'PDF fixture' });
    assert.ok(!calls.some(c => c.action === 'read_brand_document' || c.action === 'update_brand_guide'), 'Storage-only upload must not read or apply private facts');
    const image = await client.callTool({ name: 'socialsuite_upload_note_image', arguments: { noteId: guideId, fileName: 'animation.gif', dataBase64: Buffer.from('GIF fixture').toString('base64') } });
    assert.ok(!image.isError, image.content[0].text);
    assert.equal(uploads[1].type, 'image/gif');
    assert.deepEqual(JSON.parse(image.content[0].text), { reference: 'note-image:note/file.gif' });
    assert.ok(!calls.some(c => c.action === 'update_note'), 'Uploading an image must not replace a collaborative note');
    for (const [action,input] of [
      ['get_notification_settings', {}],
      ['set_notification_preference', {kind:'channels',channel:'in_app',enabled:false}],
      ['request_review_email', {feedId:guideId,reviewerId:documentId,confirm:true}],
    ]) {
      const name = 'socialsuite_' + action;
      assert.equal(tools.find(t => t.name === name).annotations.readOnlyHint, action==='get_notification_settings');
      const result = await client.callTool({name,arguments:input});
      assert.ok(!result.isError,result.content[0].text);
      assert.deepEqual(calls.at(-1),{action,input});
    }
  } finally { await client.close(); await new Promise(resolve => http.close(resolve)); }
});
