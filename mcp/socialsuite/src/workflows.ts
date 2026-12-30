import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod/v4';
import { callAgentApi, textResult } from './gateway.js';
import { attachmentsSchema } from './attachments.js';
import { askAnalytics } from './analytics-ai.js';

const id = z.string().uuid();
const conversation = { conversationId: id };
const context = { projectId: id.nullable().optional(), brandId: id.nullable().optional() };
const source = z.enum(['ga4', 'gsc', 'gbp', 'google_ads', 'meta_ads', 'seo', 'instagram', 'facebook_organic', 'linkedin_organic', 'tiktok_organic', 'youtube', 'pinterest_organic', 'threads', 'x_organic']);
const connectableSource = source;
const period = { clientId: id, start: z.iso.date(), end: z.iso.date(), compare: z.boolean().optional() };

type DashboardDetail = {
  mappings: { id: string; source: string }[];
  jobs: { mapping_id: string }[];
  reports: {
    mapping_id: string;
    data: {
      provider: string;
      source: string;
      resourceId: string;
      period: unknown;
      timezone: string;
      dataThrough: string | null;
      warnings: string[];
      totals?: { keyEvents?: number | null };
      ga4KeyEvents?: { counts: Record<string, number>; complete: boolean } | null;
      breakdowns: Record<string, { label: string }[]>;
    };
  }[];
};

export function registerWorkflows(server: McpServer) {
  const tool = (action: string, description: string, schema: Record<string, z.ZodType> = {}, readOnly = false) =>
    server.registerTool(`socialsuite_${action}`, {
      description, inputSchema: schema, annotations: { readOnlyHint: readOnly },
    }, async input => {
      if (action === 'analytics_connect_source') {
        if (input.source === 'seo' && !input.apiKey) throw new Error('SE Ranking requires the client\'s API key.');
        if (input.source !== 'seo' && input.apiKey !== undefined) throw new Error('apiKey is only accepted for SE Ranking (source: seo).');
      }
      return textResult(await callAgentApi(action, input));
    });

  tool('get_agent_catalog', 'Discover current Super AI choices (including Auto), Studio models, Analytics AI and Reports actions. Use superAiModels.choices and its default for current chats. legacyMissionModels applies to older campaign missions.', {}, true);
  tool('super_ai_bootstrap', 'List accessible Super AI chats, projects, brands, credits and personal chat state.', {}, true);
  tool('super_ai_health', 'Admin only: check Super AI provider/model and recovery availability without generating content.', {}, true);
  tool('super_ai_create', 'Create a brand/project-aware Super AI chat. Does not generate content.', context);
  tool('super_ai_thread', 'Read chat history, requests, artifacts and membership. Use after request completion to retrieve drafts and sources, including social post metadata, reported metrics and availability.', conversation, true);
  tool('super_ai_request', 'Poll a Super AI request, including status, stage, partial text, errors and credit settlement. Poll with a delay until succeeded, failed or canceled; never resend with a new ID after an uncertain result.', { requestId: id }, true);
  tool('super_ai_configure', 'Rename or change project/brand context of an accessible chat; context changes may be blocked while a request runs.', { ...conversation, ...context, title: z.string().trim().min(1).max(180).optional() });
  tool('super_ai_state', 'Set both personal pinned and archived state for a chat. Preserve the current value of the other flag.', { ...conversation, pinned: z.boolean(), archived: z.boolean() });
  tool('super_ai_quote', 'Estimate credits before generation. For social post analysis and connected benchmarks, check returned social scope and max_credits before authorizing send. Select a model from get_agent_catalog; deep uses Deep Work. Optional attachments contain extracted text and JPEG/PNG/WebP base64 data URLs, not paths/raw documents; confirm the attachment backend rollout first. Inspect returned model because images may select a vision model. Quote does not generate an answer. Refresh expired quotes or changed context before send.', {
    ...conversation, ...context, prompt: z.string().trim().min(1).max(30000).describe('Include up to five public Instagram, TikTok, YouTube, Facebook or X post URLs across prompt and pageUrl. For a connected benchmark ask e.g. Compare this with our last 10 Reels in a project-linked chat.'), model: z.string().min(1).describe('Use auto for server routing or a current ID from superAiModels.choices in get_agent_catalog. Verify the resolved model and credit estimate before send.'),
    specialist: z.enum(['auto', 'research', 'strategy', 'writing', 'google-ads', 'social', 'website']).optional(),
    deep: z.boolean().optional(), research: z.boolean().optional(), researchProvider: z.enum(['tavily', 'sonar']).optional(),
    pageUrl: z.url().describe('Read a page. Supported public post links use social analysis automatically. Extra web research is optional.').optional(), artifactId: id.optional(),
    attachments: attachmentsSchema.optional(),
  });
  tool('super_ai_send', 'Accept a Super AI quote and start generation; reserves/spends credits. Use a fresh requestId for a new request; reuse the same requestId and quoteId after an uncertain response. Poll super_ai_request.', { requestId: id, quoteId: id });
  tool('super_ai_cancel', 'Cancel the active request in a chat; provider work already performed may still cost credits.', conversation);
  tool('super_ai_delete', 'Owner only: delete a chat and cancel its work.', conversation);
  tool('super_ai_share', 'Owner only: share a chat with a workspace user, change view/contribute access, or remove access.', { ...conversation, userId: id, role: z.enum(['view', 'contribute', 'remove']) });
  tool('super_ai_destinations', 'List workspace project/folder/campaign destinations and existing content placeholders for saving a Super AI draft.', conversation, true);
  tool('super_ai_artifact_saves', 'Read active saves for an artifact and its ancestors, including content updated_at needed to replace a placeholder safely.', { ...conversation, artifactId: id }, true);
  tool('super_ai_revise', 'Create a validated revision of a Super AI artifact without model generation. Reuse revisionId only for identical edits.', { ...conversation, artifactId: id, revisionId: id, name: z.string().min(1), fields: z.record(z.string(), z.unknown()) });
  tool('super_ai_commit', 'Save an approved Super AI artifact as a campaign draft; does not publish. Reuse saveId after uncertain responses. Existing items require expectedUpdatedAt from current content.', {
    ...conversation, artifactId: id, saveId: id,
    destination: z.object({
      projectId: id.optional(), projectName: z.string().trim().min(1).max(150).optional(),
      folderId: id.optional(), folderName: z.string().trim().min(1).max(150).optional(),
      campaignId: id.optional(), campaignName: z.string().trim().min(1).max(150).optional(),
      itemId: id.optional(), expectedUpdatedAt: z.string().min(1).optional(),
    }),
  });
  tool('super_ai_undo', 'Undo a Super AI save using its original saveId; fails safely if the saved content changed.', { saveId: id });
  tool('super_ai_branch', 'Branch chat history before a selected message into a new chat. Does not start generation.', { ...conversation, messageId: id });

  tool('analytics_bootstrap', 'List workspace analytics clients, connections, active mappings, projects and portal clients.', {}, true);
  server.registerTool('socialsuite_analytics_dashboard', {
    description: 'Read client reports for inclusive YYYY-MM-DD dates, optionally with the previous period. Set source to prioritize and return one source, or overview for all sources. A preview is provisional. Poll for full detail. Use detail: ga4_key_events for named GA4 counts, coverage and the aggregate. For SEO reporting, use detail: ga4_organic_search for the GA4 Organic Search channel row or seo_keyword_rankings for SE Ranking tracked keyword rows. These are dashboard reads and can supply dated report snapshots. Use reports_catalog to discover live Reports bindings. Inspect jobs, source warnings and data-through dates before using rows. An empty result is unavailable.',
    inputSchema: {
      ...period,
      source: z.union([source, z.literal('overview')]).optional().describe('Prioritize this source for headline totals. Omit for the original full dashboard.'),
      detail: z.enum(['ga4_key_events', 'ga4_organic_search', 'seo_keyword_rankings']).optional(),
    },
    annotations: { readOnlyHint: true },
  }, async ({ detail, ...input }) => {
    const selected = detail ? (detail === 'seo_keyword_rankings' ? 'seo' : 'ga4') : input.source;
    if (detail && input.source && input.source !== 'overview' && input.source !== selected)
      throw new Error('Dashboard source does not match the requested detail.');
    if (!selected || selected === 'overview') return textResult(await callAgentApi('analytics_dashboard', input));

    const dashboard = await callAgentApi<DashboardDetail>('analytics_dashboard', input);
    const organic = detail === 'ga4_organic_search';
    const mappings = dashboard.mappings.filter(mapping => mapping.source === selected);
    const mappingIds = new Set(mappings.map(mapping => mapping.id));
    const breakdown = organic ? 'sessionDefaultChannelGroup' : 'keywords';
    const reports = dashboard.reports.filter(report => mappingIds.has(report.mapping_id) &&
      report.data.source === selected && (detail !== 'seo_keyword_rankings' || report.data.provider === 'seranking')).map(report => {
      if (!detail) return report;
      const { provider, source, resourceId, period, timezone, dataThrough, warnings, breakdowns } = report.data;
      if (detail === 'ga4_key_events') {
        // Preserve exact property-specific names and distinguish unavailable
        // breakdowns from a complete period with no conversions.
        return { ...report, data: {
          provider, source, resourceId, period, timezone, dataThrough, warnings,
          totals: { keyEvents: report.data.totals?.keyEvents ?? null },
          ga4KeyEvents: report.data.ga4KeyEvents ?? null,
        } };
      }
      const rows = breakdowns?.[breakdown] ?? [];
      return {
        ...report,
        data: {
          provider, source, resourceId, period, timezone, dataThrough, warnings,
          breakdowns: { [breakdown]: organic ? rows.filter(row => row.label === 'Organic Search') : rows },
        },
      };
    });
    return textResult({ ...dashboard, mappings, jobs: dashboard.jobs.filter(job => mappingIds.has(job.mapping_id)), reports });
  });
  server.registerTool('socialsuite_analytics_ai_ask', {
    description: 'Ask Analytics AI to analyze one client’s connected data or prepare a shareable answer. On a current backend, ask for specific Windsor breakdowns such as GA4 sessions by browser, Meta Ads by placement, or Google Ads by age and gender. Use the returned evidence and warnings per account and breakdown. A completed response costs 0.5 credits. Require the analytics-ai capability, enabled Analytics AI for the workspace, a write key and authorization to spend. Submit a UUID requestId and retain it after interruption. The response includes the credit receipt.',
    inputSchema: {
      requestId: id, clientId: id,
      period: z.object({ start: z.iso.date(), end: z.iso.date() }).refine(range => range.start <= range.end, 'Choose an inclusive date range in order.'),
      section: z.union([z.literal('overview'), source]).optional(),
      responseFormat: z.enum(['analysis', 'message']).optional(),
      messages: z.array(z.discriminatedUnion('role', [
        z.object({ role: z.literal('user'), content: z.string().trim().min(1).max(6000)
          .describe('Name the source, requested metrics and breakdown, and the campaign when relevant.') }),
        z.object({ role: z.literal('assistant'), content: z.string().trim().min(1).max(18000) }),
      ])).min(1).max(20).refine(messages => messages.at(-1)?.role === 'user' && messages.reduce((total, message) => total + message.content.length, 0) <= 36000,
        'Use a shorter conversation ending with a user question.'),
      authorizeCredits: z.literal(true),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  }, async (input, { signal }) => textResult(await askAnalytics(input, signal)));
  tool('analytics_save_client', 'Create or update an Analytics client. Updates replace name, website, project and portal-client links; preserve links the user did not ask to change.', { clientId: id.optional(), name: z.string().trim().min(1).max(120), website: z.string().optional(), projectId: id.nullable().optional(), portalClientId: id.nullable().optional() });
  tool('analytics_client_preferences', 'Set Analytics client favorite/archive flags.', { clientId: id, favorite: z.boolean().optional(), archived: z.boolean().optional() });
  tool('analytics_connect_source', 'Connect GA4, GSC, GBP, Google/Meta Ads or organic social sources through Windsor consent. For seo, supply the client\'s SE Ranking apiKey; no Windsor consent is used. Never echo or persist the key outside provider setup. Return Windsor authorization URLs privately and avoid restarting after an account was shared.', { clientId: id, source: connectableSource, apiKey: z.string().trim().min(1).max(4096).optional(), restart: z.boolean().optional() });
  tool('analytics_seo_credits', 'Read SE Ranking subscription API credits for an existing client-owned SEO connection. Returns quota/status and check time, never credentials. These are provider credits, separate from SocialSuite AI credits.', { clientId: id, connectionId: id }, true);
  tool('analytics_seo_audit_details', 'Read paginated SE Ranking audit URLs, affected URLs for an issue, or per-page snippets from an existing dashboard report. Use mappingId and reportId from analytics_dashboard; preserve report scope. This reads provider details without refreshing a report.', { mappingId: id, reportId: id, offset: z.number().int().nonnegative().optional(), issueCode: z.string().min(1).optional(), urlId: z.string().min(1).optional() }, true);
  tool('analytics_resources', 'Discover provider accounts/properties and SEO engines after user authorization. Requires a write key like the app provider-discovery workflow.', { clientId: id, connectionId: id, source, resourceId: z.string().optional() });
  tool('analytics_map', 'Map an authorized provider resource to a client and enqueue initial reports. SEO requires engineId from resources.', { clientId: id, connectionId: id, source, resourceId: z.string().min(1), engineId: z.string().optional() });
  tool('analytics_unmap', 'Deactivate an Analytics source mapping.', { mappingId: id });
  tool('analytics_disconnect', 'Disconnect a provider connection and deactivate its mappings.', { connectionId: id });
  tool('analytics_refresh', 'Force-refresh client reports for explicit dates. Provider jobs run asynchronously; poll dashboard with a delay to inspect readiness.', period);
}
