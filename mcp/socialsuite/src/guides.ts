import { createHash } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod/v4';
import { textResult } from './gateway.js';
import { guideContent, connectorVersion, skillVersion } from './guide-content.js';

const topics = ['overview', 'workflows', 'reports', 'analytics', 'super-ai', 'image-studio', 'tool-map', 'brand-guide'] as const;
export const serverInstructions = 'Before SocialSuite work, call socialsuite_whoami to check identity and capabilities, then socialsuite_get_workflow_guide for the requested topic. Guides and tool schemas come from this server release. Discover model IDs with socialsuite_get_agent_catalog. Never assume authorization to spend credits, publish, or delete. Remote uploads accept file contents; local file paths are not accessible to the remote server.';

export async function getGuide(topic: typeof topics[number]) {
  const markdown = guideContent[topic];
  return { topic, connectorVersion, skillVersion, revision: createHash('sha256').update(markdown).digest('hex'), markdown };
}

export function registerGuides(server: McpServer) {
  server.registerTool('socialsuite_get_workflow_guide', {
    title: 'Current SocialSuite workflow guide',
    description: 'Read the current guide before the corresponding SocialSuite workflow. Fetch overview first if unsure, then the relevant topic. References named in overview are available by topic through this tool; do not look for remote reference files on the user device. No account data or mutations.',
    inputSchema: { topic: z.enum(topics).default('overview') },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async ({ topic }) => textResult(await getGuide(topic)));
  for (const topic of topics) {
    server.registerResource(`socialsuite-guide-${topic}`, `socialsuite://guides/${topic}`, { mimeType: 'text/markdown', description: `Current ${topic} workflow guide` }, async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: (await getGuide(topic)).markdown }] }));
  }
}
