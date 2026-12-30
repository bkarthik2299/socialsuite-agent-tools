import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const uuid = '11111111-1111-4111-8111-111111111111';
test('MCP protocol: discovery, forwarding, validation, errors and signed local uploads', async () => {
  const calls = [];
  let uploaded;
  const http = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (req.method === 'PUT') {
      uploaded = Buffer.concat(chunks);
      res.end('{}'); return;
    }
    const body = JSON.parse(Buffer.concat(chunks).toString());
    calls.push(body);
    res.setHeader('Content-Type', 'application/json');
    if (body.action === 'remove_team_member') {
      res.statusCode = 403; res.end(JSON.stringify({ error: 'Only admins can remove team members.' })); return;
    }
    if (body.action === 'super_ai_quote' && body.input.pageUrl) {
      if (body.input.conversationId !== uuid) {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: 'No access to conversation' }));
        return;
      }
      res.end(JSON.stringify({ result: { social: { links: 2, benchmark: true, video: false, cached: false }, max_credits: 8 } }));
      return;
    }
    const result = body.action.startsWith('prepare_')
      ? { signedUrl: `http://127.0.0.1:${http.address().port}/upload`, path: 'org/inputs/test.png', attachment: { id: uuid, name: 'test.png', storagePath: 'org/task/test.png' } }
      : { echoed: body };
    res.end(JSON.stringify({ result }));
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const transport = new StdioClientTransport({ command: process.execPath, args: ['dist/api-key-index.js'], env: {
    ...process.env, SOCIALSUITE_API_KEY: 'ss_write_test', SOCIALSUITE_AGENT_API_URL: `http://127.0.0.1:${http.address().port}`,
  } });
  const client = new Client({ name: 'offline-test', version: '1.0.0' });
  const dir = await mkdtemp(join(tmpdir(), 'socialsuite-mcp-'));
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    for (const name of ['get_studio_job', 'start_studio_job', 'upload_studio_image', 'set_task_attachments', 'update_team_member_role', 'get_agent_catalog', 'super_ai_quote', 'super_ai_send', 'super_ai_thread', 'super_ai_commit', 'analytics_dashboard', 'analytics_map']) {
      assert.ok(tools.some(t => t.name === `socialsuite_${name}`), name);
    }
    assert.equal(tools.find(t => t.name === 'socialsuite_get_studio_job').annotations.readOnlyHint, true);
    const quote = tools.find(t => t.name === 'socialsuite_super_ai_quote');
    assert.match(quote.inputSchema.properties.prompt.description, /five public/);
    assert.match(quote.inputSchema.properties.model.description, /auto.*superAiModels.choices/);
    const socialInput = {
      conversationId: uuid, projectId: uuid, model: 'auto',
      prompt: 'Compare https://www.instagram.com/reel/EXAMPLE/ and this page with our last 10 Reels.',
      pageUrl: 'https://www.instagram.com/reel/SECOND/', research: false,
    };
    const getQuote = input => client.callTool({ name: quote.name, arguments: input });
    const estimate = await getQuote(socialInput);
    assert.deepEqual(calls.at(-1), { action: 'super_ai_quote', input: socialInput });
    assert.deepEqual(JSON.parse(estimate.content[0].text), {
      social: { links: 2, benchmark: true, video: false, cached: false }, max_credits: 8,
    });
    const deniedQuote = await getQuote({ ...socialInput, conversationId: '22222222-2222-4222-8222-222222222222' });
    assert.ok(deniedQuote.isError);
    assert.match(deniedQuote.content[0].text, /No access/);
    const beforeInvalid = calls.length;
    assert.ok((await getQuote({ ...socialInput, pageUrl: 'invalid' })).isError);
    assert.equal(calls.length, beforeInvalid);
    const taskSchema = tools.find(t => t.name === 'socialsuite_update_task').inputSchema;
    assert.ok(taskSchema.properties.updates.properties.assigneeId.description.includes('userId'));
    assert.ok(taskSchema.properties.updates.properties.projectId);
    assert.ok(taskSchema.properties.updates.properties.dueDate);
    const args = { requestId: uuid, tool: 'generate', settings: { model: 'openai/gpt-image-2.5-flare', prompt: 'A red bicycle', ratio: '3:4', count: 2 } };
    await client.callTool({ name: 'socialsuite_start_studio_job', arguments: args });
    assert.deepEqual(calls.at(-1), { action: 'start_studio_job', input: args });
    assert.equal(tools.find(t => t.name === 'socialsuite_bulk_update_tasks').annotations.readOnlyHint, false);
    const cases = [
      ['list_tasks', { limit: 100, offset: 100 }],
      ['create_task', { title: 'Review', status: 'todo', dueDate: '2027-01-31', repeatRule: 'monthly', checklist: [{text:'Verify',done:false}] }],
      ['update_task', { taskId: uuid, updates: { checklist: [], repeatRule: null } }],
      ['bulk_update_tasks', { taskIds: [uuid], updates: { status: 'review', assigneeId: null } }],
      ['update_task', { taskId: uuid, updates: { assigneeId: uuid, projectId: uuid, dueDate: '2026-11-15', status: 'custom-stage' } }],
      ['update_task', { taskId: uuid, assignee_id: null, due_date: '', folder_id: null }],
      ['create_task', { title: 'Assigned card', assigneeId: uuid, campaignId: uuid, dueDate: '2026-11-15', status: 'todo' }],
      ['super_ai_quote', { conversationId: uuid, model: 'discovered/model', prompt: 'Write two posts', deep: true, researchProvider: 'sonar' }],
      ['super_ai_quote', { conversationId: uuid, model: 'discovered/model', prompt: 'Use the attached brief', attachments: [{ name: 'brief.md', size: 42, text: 'Write a launch campaign', images: [] }, { name: 'reference.png', size: 100, text: '', images: ['data:image/png;base64,aGVsbG8='] }] }],
      ['super_ai_send', { requestId: uuid, quoteId: uuid }],
      ['super_ai_commit', { conversationId: uuid, artifactId: uuid, saveId: uuid, destination: { projectId: uuid, folderId: uuid, campaignId: uuid, itemId: uuid, expectedUpdatedAt: '2026-10-07T12:00:00Z' } }],
      ['analytics_dashboard', { clientId: uuid, start: '2026-09-01', end: '2026-09-30', compare: true }],
      ['analytics_map', { clientId: uuid, connectionId: uuid, source: 'seo', resourceId: 'provider-account', engineId: 'engine' }],
      ['analytics_connect_source', { clientId: uuid, source: 'seo', apiKey: 'private-test-key' }],
      ['analytics_seo_credits', { clientId: uuid, connectionId: uuid }],
      ['analytics_seo_audit_details', { mappingId: uuid, reportId: uuid, offset: 100, issueCode: 'broken_links', urlId: '123' }],
    ];
    for (const source of ['ga4', 'gsc', 'gbp', 'google_ads', 'meta_ads', 'instagram', 'facebook_organic', 'linkedin_organic', 'tiktok_organic', 'youtube', 'pinterest_organic', 'threads', 'x_organic']) {
      cases.push(['analytics_connect_source', { clientId: uuid, source }]);
      cases.push(['analytics_resources', { clientId: uuid, connectionId: uuid, source }]);
      cases.push(['analytics_map', { clientId: uuid, connectionId: uuid, source, resourceId: 'authorized-account' }]);
    }
    for (const [action, input] of cases) {
      const result = await client.callTool({ name: `socialsuite_${action}`, arguments: input });
      assert.ok(!result.isError, result.content[0].text);
      assert.deepEqual(calls.at(-1), { action, input });
    }
    for (const action of ['super_ai_thread', 'super_ai_request', 'analytics_dashboard', 'analytics_seo_credits', 'analytics_seo_audit_details', 'get_agent_catalog']) {
      assert.equal(tools.find(t => t.name === `socialsuite_${action}`).annotations.readOnlyHint, true);
    }
    for (const action of ['super_ai_quote', 'super_ai_send', 'super_ai_commit', 'analytics_refresh', 'analytics_resources']) {
      assert.equal(tools.find(t => t.name === `socialsuite_${action}`).annotations.readOnlyHint, false);
    }
    const prior = calls.length;
    for (const [action, input] of [
      ['bulk_update_tasks', {taskIds:[uuid,uuid],updates:{status:'done'}}],
      ['bulk_update_tasks', {taskIds:[uuid],updates:{title:'overwrite'}}],
      ['update_task', { taskId: uuid, updates: { checklist: [{text:'Review',done:'yes'}] } }],
      ['update_task', { taskId: uuid, updates: { repeatRule: 'yearly' } }],
      ['update_task', { taskId: uuid, updates: { assignedTo: uuid } }],
      ['update_task', { taskId: uuid, updates: {} }],
      ['update_task', { taskId: uuid, updates: { dueDate: '2026-02-30' } }],
      ['update_task', { taskId: uuid, dueDate: 'tomorrow' }],
      ['update_task', { taskId: uuid, updates: { sortOrder: 1.5 } }],
      ['super_ai_send', { requestId: uuid }],
      ['analytics_dashboard', { clientId: uuid, start: 'yesterday', end: 'today' }],
      ['super_ai_state', { conversationId: uuid, pinned: true }],
      ['analytics_connect_source', { clientId: uuid, source: 'seo' }],
      ['analytics_connect_source', { clientId: uuid, source: 'seo', apiKey: '   ' }],
      ['analytics_connect_source', { clientId: uuid, source: 'ga4', apiKey: 'private-test-key' }],
      ['analytics_connect_source', { clientId: uuid, source: 'instagram', apiKey: 'private-test-key' }],
      ['analytics_seo_credits', { clientId: uuid }],
      ['analytics_seo_audit_details', { mappingId: uuid }],
      ['analytics_seo_audit_details', { mappingId: uuid, reportId: uuid, offset: -1 }],
      ['analytics_map', { clientId: uuid, connectionId: uuid, source: 'facebook', resourceId: 'account' }],
      ...[
        [{ name: 'empty.txt', size: 1, text: '', images: [] }],
        [{ name: 'brief.txt', size: 1, text: 'x'.repeat(60001), images: [] }],
        [{ name: 'brief.txt', size: 10 * 1024 * 1024 + 1, text: 'Brief', images: [] }],
        Array.from({ length: 6 }, () => ({ name: 'brief.txt', size: 1, text: 'Brief', images: [] })),
        Array.from({ length: 2 }, () => ({ name: 'brief.txt', size: 1, text: 'x'.repeat(50001), images: [] })),
        [{ name: 'reference.png', size: 1, text: '', images: Array(21).fill('data:image/png;base64,aGVsbG8=') }],
        [{ name: 'reference.png', size: 1, text: '', images: ['https://example.com/image.png'] }],
        [{ name: 'reference.png', size: 1, text: '', images: ['data:image/gif;base64,aGVsbG8='] }],
      ].map(attachments => ['super_ai_quote', { conversationId: uuid, model: 'discovered/model', prompt: 'Read these files', attachments }]),
    ]) assert.equal((await client.callTool({ name: `socialsuite_${action}`, arguments: input })).isError, true);
    assert.equal(calls.length, prior);
    const before = calls.length;
    const invalid = await client.callTool({ name: 'socialsuite_start_studio_job', arguments: { ...args, settings: { count: 9 } } });
    assert.equal(invalid.isError, true);
    assert.equal(calls.length, before, 'invalid request must not reach the API');
    const denied = await client.callTool({ name: 'socialsuite_remove_team_member', arguments: { memberId: uuid } });
    assert.equal(denied.isError, true);
    assert.match(denied.content[0].text, /Only admins/);
    const file = join(dir, 'test.png');
    await writeFile(file, Buffer.from([137, 80, 78, 71, 1, 2, 3]));
    const upload = await client.callTool({ name: 'socialsuite_upload_studio_image', arguments: { filePath: file } });
    assert.equal(upload.isError, undefined);
    assert.equal(uploaded.length, 7);
    assert.deepEqual(JSON.parse(upload.content[0].text), { path: 'org/inputs/test.png' });
    assert.doesNotMatch(upload.content[0].text, /signedUrl|token/);
    const taskUpload = await client.callTool({ name: 'socialsuite_upload_task_attachment', arguments: { taskId: uuid, filePath: file } });
    assert.ok(JSON.parse(taskUpload.content[0].text).attachment);
    assert.equal(calls.at(-1).action, 'prepare_task_attachment_upload');
    assert.equal(calls.at(-1).input.taskId, uuid);
  } finally {
    await client.close();
    await new Promise(resolve => http.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
