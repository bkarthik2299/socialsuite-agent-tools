# SocialSuite Agent Tools

The maintained MCP connector and portable Social Suite skill for Claude, Codex, Hermes, Perplexity Computer, OpenAI agents and other compatible MCP clients.

[Social Suite](https://www.socialsuite.app/) is an AI-powered workspace for campaign planning, Super AI content, Image Studio, client approvals and marketing analytics. This repository connects agents to those workflows using the account owner's permissions.

**Separate public repository:** https://github.com/bkarthik2299/socialsuite-agent-tools

Connector **0.15.1** exposes **177 tools**, with portable skill **2.4.1**. It uses a SocialSuite Agent API key.

## Connect remotely (recommended for new connections)

Use **https://mcp.socialsuite.app/mcp** in your AI client's remote MCP settings, then connect through OAuth or your own SocialSuite Agent API key. Remote users do not need Node.js, a repository clone, or copied skill references. The existing local connector remains supported during the staged migration.

Start at the app's [Social Suite MCP setup page](https://www.socialsuite.app/socialsuite-mcp). Reuse your existing key. New app/MCP-created keys default to Write for permitted edits and paid workflows; choose Read for inspection only. Existing Read keys retain their permissions. Enter the key on the SocialSuite approval page or in the client's secure bearer-credential settings. Keep keys out of chat, copied setup prompts and source control.

**Cloud, SSH and headless agents:** use RFC 8628 device authorization. Open the agent's complete verification link, confirm the matching connection code, and enter your existing key once. The browser stays on a SocialSuite success page while the agent polls and finishes automatically; no callback URL needs copying. Current Hermes supports [this device configuration](examples/hermes-remote-device.example.yaml) and `hermes mcp login socialsuite --flow device` on the same host/profile as its gateway. Desktop clients with a reachable callback keep their normal browser OAuth. Each client must support and select the appropriate flow; a server update cannot change a client's login mode. See [headless sign-in](docs/remote-migration.md#cloud-and-headless-sign-in).

DNS, HTTPS, readiness and discovery checks pass. The approved real-account browser/SDK pilot also passed tool discovery, workspace reads, guide retrieval, refresh, reconnection and revocation. The original **https://socialsuite-mcp.vercel.app/mcp** address keeps its own OAuth endpoints for existing connections. Client-specific and paid/write workflow pilots remain required before moving those users; see the [verification record](docs/remote-migration.md#verified-production-rollout--december-6-2026).

Claude, Codex, Hermes, Perplexity Computer and OpenAI agents use the same endpoint; each client controls how it configures authentication and approvals. See [Codex configuration](examples/codex-remote.example.toml), [Claude Code configuration](examples/claude-code-remote.example.json), and [the migration guide](docs/remote-migration.md). These examples are not automatically applied to anyone's configuration.

The GitHub repository remains the source of both tool code and skill references. Reviewed merges to `main` deploy through Vercel after build tests and dependency audit. Builds package the matching guides into the server release. Clients retrieve current guidance through `socialsuite_get_workflow_guide`; the [portable entrypoint skill](skills/socialsuite/SKILL.md) is optional. Reload tool discovery when a release changes schemas.

For Studio images and task files, prefer direct signed uploads for large files. Vercel's request-size limit still applies to inline payloads, including large prepared Super AI attachments. Keep the local connector for those workflows until their remote path is verified; no existing user is automatically migrated.

For local HTTP development after installing/building:

```sh
npm --prefix mcp/socialsuite run start:remote
```

Run that command from the repository root after building. It binds to `127.0.0.1:3000`; callers supply their own Agent API key in an Authorization Bearer header. It never falls back to the process's local key for HTTP callers. Development OAuth requires an explicitly configured development auth store. Production is already deployed on the separate `socialsuite-mcp` Vercel project, using isolated encrypted storage in the existing Supabase project. Keep the development file store on the local machine.

## Local installation (optional fallback)

Local stdio and development installations require **Node.js 22 or newer** (22 and 24 are checked in CI). Remote clients do not need this installation.

```bash
git clone https://github.com/bkarthik2299/socialsuite-agent-tools.git
cd socialsuite-agent-tools/mcp/socialsuite
npm ci
npm run build
```

Create `mcp/socialsuite/.env` from `.env.example` and set:

```env
SOCIALSUITE_API_KEY=your_own_socialsuite_api_key
```

Create a key in SocialSuite **My Account → Agent API Keys**, or the app's **Social Suite MCP** setup page. Read keys inspect data. Write actions also require workspace editor/admin access. For staging or self-hosting, use `SOCIALSUITE_AGENT_API_URL` for the backend. Set `SOCIALSUITE_APP_URL` to the matching browser origin for note links and report sharing on that instance.

Never commit `.env`, passwords, API keys, service-role keys or generated session tokens. Each person uses their own key. Client-provided environment variables take precedence over `.env`.

## Connect a local stdio client

Run the local **stdio** MCP server with `node` and the absolute path to `mcp/socialsuite/dist/api-key-index.js`. The backend Agent API URL is an HTTP application API, not a remote MCP endpoint.

### Hermes

Add the entry from [examples/hermes-config.example.yaml](examples/hermes-config.example.yaml) to `~/.hermes/config.yaml`, replacing the server path. Hermes CLI registration is also available:

```bash
hermes mcp add socialsuite --command node --args "/absolute/path/to/socialsuite-agent-tools/mcp/socialsuite/dist/api-key-index.js"
```

Copy the **entire** `skills/hermes/socialsuite` folder, including `references`, into `~/.hermes/skills/social-media/socialsuite` (or your configured Hermes skills directory). Restart the MCP connection/session after updates. Hermes may prefix tools as `mcp_socialsuite_socialsuite_*`.

See the official [Hermes MCP documentation](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp/) and [skills documentation](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills/) for client-specific settings.

### Other MCP clients

[examples/mcp-config.example.json](examples/mcp-config.example.json) shows the common `mcpServers` JSON format used by clients such as Claude Desktop and Cursor. Replace the absolute path and adapt the config location/format to your harness. Install the same complete skill folder wherever that client discovers `SKILL.md` skills. Clients without skill support can still discover and call MCP tools; load the skill instructions manually when needed. No npm package has been published; install from this repository.

### Verify without changing data

```bash
npm run smoke
```

Or ask your agent:

> Use SocialSuite MCP. Identify my connected account and workspace, inspect key permission and backend capabilities, then discover the current model catalog. Do not change data or spend credits.

Use the capabilities reported by `socialsuite_whoami` to check feature availability. Agent API 0.7.0 adds `analytics-ai` and `calendar-task-deadlines`. DIY Reports requires `diy-reports` and discovered `reportActions`. The catalog returns current model and workflow choices. Look up provider-specific requirements in the Analytics skill reference. The API key stays scoped to its workspace even if the user switches organizations in the browser.

## Feature coverage

| Surface | Coverage |
| --- | --- |
| Super AI | Chats, project/brand context, history, prepared image/document attachments on quotes, credit estimates, paid generation, research, polling, drafts, manual/AI revisions, destinations, saving/undo, branching, sharing, pin/archive, cancel/delete, admin health |
| Analytics | Clients, preferences, GA4/GSC/GBP/Google Ads/Meta Ads and eight organic social sources via Windsor, SE Ranking setup and audit drilldowns, SEO API credits, date ranges including All time, and Analytics AI with evidence and a 0.5-credit completion receipt |
| Image Studio | GPT Image 2 / 2.5 Flare / 2.5 Sunburst model selection, generation, editing, prompt tools, uploads, jobs, collections, favorites and campaign draft placement |
| DIY Reports | Manual and connected tables, horizontal/vertical layouts, metric discovery, table and KPI formulas, KPI targets, charts, report-only branding, revision-safe saves, copies, and sign-in-free report/image links with update and revoke actions |
| Workspace | Projects, folders, campaigns, content, calendar events and task deadlines, tasks/stages/comments/references, notes/images/personal pins, inbox notifications, Feed Monitor, Client Portal reviews |
| Brand | Research v2 setup and selective review, version-checked fields/history, public logo/reference uploads, private document upload/read/review/delete, live Markdown brief, explicit knowledge compilation, saved Markdown edits, visual analysis and brand-aware images |
| Account/team | Identity/profile, API keys, members/invitations, admin role changes/removal, micro-tool registry, credit balance and paginated monthly Activity ledger |
| Existing AI missions | Start/poll/commit/cancel, run history, custom agents and workflow order; retained for existing mission workflows |
| Password Vault | Metadata and credential writes; plaintext writes now use the app's authenticated AES-GCM vault format with server-only `VAULT_ENCRYPTION_KEY` |

Read the [skill](skills/hermes/socialsuite/SKILL.md) for feature workflows. Super AI, Analytics and Reports preserve app permissions and private data boundaries through the same authenticated backend functions. They are not exposed through generic table access. Super AI worker and streaming endpoints are not MCP tools; poll request/thread tools instead. UI-only features such as chart layout, metric selection, Google sign-in and marketing navigation do not need MCP mutation tools. Saving campaign drafts does not publish to social networks.

## Upgrade

Connector 0.15.1 and skill 2.4.1 explain Auto model routing and how to reconcile GA4 key events with saved report dates. Refresh discovery and fetch the `super-ai`, `reports` and `tool-map` guides. See the [December 30 audit](docs/feature-audit-2026-12-30.md).

Connector 0.15.0 and skill 2.4.0 cover [public post analysis and connected account benchmarks](skills/hermes/socialsuite/references/super-ai.md#public-posts-and-connected-benchmarks) through [app PR #210](https://github.com/bkarthik2299/social-suite-app/pull/210). Refresh discovery and fetch the `super-ai` guide. The existing quote, send, request and thread tools carry the workflow. No new endpoint or credentials are required.

Connector 0.14.0 and skill 2.3.0 add optional dashboard source selection and `ga4_key_events` detail. See [Analytics](skills/hermes/socialsuite/references/analytics.md#custom-ranges-and-named-ga4-events) and [connected event columns](skills/hermes/socialsuite/references/reports.md#individual-ga4-key-events). The guides cover provisional totals, multi-ratio generation, selected-image edits, carousel ordering and client reviews. Use the Analytics and Reports services from [app PR #209](https://github.com/bkarthik2299/social-suite-app/pull/209). Refresh MCP discovery for the new arguments.

Connector 0.13.0 and skill 2.2.0 add personal notification settings and authorized teammate review requests. Deploy [app PR #187](https://github.com/bkarthik2299/social-suite-app/pull/187) and Agent API 0.10.0 first. Refresh tool discovery and check `notification-settings` and `review-request-email`. Email delivery has its own rollout. See [notification workflows](skills/hermes/socialsuite/references/workflows.md#personal-inbox-and-notifications).

Connector 0.12.0 and skill 2.1.0 add task pagination, checklist editing, repeating tasks and scoped bulk changes. Deploy the app task migration and Agent API 0.9.0 first. Check `task-board-v2` in discovery, refresh the tool list and fetch the [workflows guide](skills/hermes/socialsuite/references/workflows.md#tasks-and-calendar). Roll back the connector first if the backend needs to be reverted.

Connector 0.11.0 / skill 2.0.0 adds current Brand Guide reviews, private documents, asset uploads, free structured briefs, field history and explicit compilation, plus Notes images/pins, personal notifications and the monthly credit ledger. These require Agent API 0.8.0 and the advertised feature capabilities. New brand setup uses research v2; existing matching guides are returned for review without overwriting saved fields/knowledge. Read the [Brand Guide workflow](skills/hermes/socialsuite/references/brand-guide.md) and [full feature audit](docs/feature-audit-2026-12-13.md) before upgrading a self-hosted backend. The hosted guides add topic `brand-guide` and its matching resource. Reload discovery after deployment.

Remote users keep the same `/mcp` URL. Reviewed tool and skill-reference updates build together and deploy from GitHub to Vercel; fetch `socialsuite_get_workflow_guide` for each new workflow, and reload discovery when tool schemas change. There is no per-release local skill-copy step for remote clients. Infrastructure credentials and user API keys stay unchanged during ordinary releases.

Connector 0.10.1 packages every workflow reference, including `tool-map`, for remote guide retrieval. Skill 1.9.0 clarifies Notes images, personal pins, creator metadata, Vault project assignment and report source failures against app main through PR #180. The 155-tool backend contract is unchanged. Reload discovery to see the added guide topic.

Connector 0.10.0 adds device authorization for cloud/headless clients and a Write default for newly created MCP keys, preserving the existing browser, refresh and revocation flows. The current full workflow skill is 2.4.1. See [release, deployment and rollback](docs/remote-migration.md#routine-feature-and-guide-releases) for the two-repository workflow.

### Earlier feature releases

Release 0.8.0 introduced connected keyword datasets and names, arbitrary catalog metric discovery, and a draft workflow from one request through save, refresh/poll and verification. Agent API 0.7.1 advertises `reports-keyword-rows` and `reports-preview`; `reports_data` returns a resolved draft presentation without publishing. Skill 1.7.0 accompanied that historical release; use the current deployed guide or complete offline skill for the installed release.

Release 0.7.9 adds focused GA4 Organic Search and SE Ranking keyword reads to `socialsuite_analytics_dashboard`. The [Reports skill reference](skills/hermes/socialsuite/references/reports.md#seo-metrics-and-tables) covers live metric discovery, dated snapshots, and the lead inputs required for organic website attribution. The connector uses existing Agent API actions.

Release 0.7.8 returns a workspace-scoped `noteUrl` when listing, creating, or updating notes. Opening the link requires access to the note's workspace and the frontend from [app PR #157](https://github.com/bkarthik2299/social-suite-app/pull/157) or later. The skill covers collaborative Notes, task notifications from [app PR #156](https://github.com/bkarthik2299/social-suite-app/pull/156), and UTC monthly AI credit renewals from [app PR #159](https://github.com/bkarthik2299/social-suite-app/pull/159). `socialsuite_list_ai_credits` reads the current account balance and period. Detailed monthly usage and the notification inbox are available in the app. The connector uses the existing Agent API actions.

Release 0.7.7 updates `socialsuite_analytics_ai_ask` and the [Analytics skill reference](skills/hermes/socialsuite/references/analytics.md) for custom Windsor breakdowns, including Google Ads age and gender reporting. The existing tool returns separate evidence for connected accounts and breakdowns, including provider warnings. Expanded reporting requires the Agent API backend from [app PR #151](https://github.com/bkarthik2299/social-suite-app/pull/151) or later. The tool inputs and completion cost of 0.5 credits are unchanged.

Release 0.7.6 preserves the per-table `layout` field (`horizontal` or `transposed`, labelled Vertical in the app) during MCP saves. `socialsuite_reports_share` now also returns `snapshotUrl` for the vertical JPEG and a ready-to-use `message` with the report link. Existing `url`/`status` and explicit `updatePreview` behavior are retained. Skill 1.6.6 covers the icon-only layout controls, compact vertical snapshots independent of the saved table orientation, aligned values, report-only branding, automatic browser Share preparation, clickable image preview and **Copy image & text** / WhatsApp actions. Layout support requires the Reports backend from app PR #147 or later; the server image route requires the frontend/server deployment from PR #144 or later. This release needs no new API action or database migration.

Release 0.7.0 adds `socialsuite_reports_share`, `socialsuite_analytics_ai_ask` and `socialsuite_list_task_deadlines`. An active report link can be copied again without changing the preview. Set `updatePreview: true` to share the latest saved version at the same URL. The last two tools require Agent API 0.7.0. Analytics AI also needs the enabled backend feature and authorization to spend credits.

Release 0.6.0 adds 14 dedicated DIY Reports tools and the complete [Reports workflow reference](skills/hermes/socialsuite/references/reports.md). It requires Agent API 0.6.0 capability `diy-reports`, the Reports database migration and `reports-api` deployment. Reports delegate to the same user-authenticated app workflow, keep manual values and stable formula IDs, and reject stale revisions. Logo upload takes a normal local file; the user does not supply a URL. Public snapshots require explicit authorization. Read structured versions through MCP; CSV/XLSX/PDF downloads remain app exports.

The model catalog now includes current Super AI choices and Auto; older campaign-mission models have a separate catalog. The skill also explains Calendar task deadlines and distinguishes them from events. The connector lockfile includes the patched Hono dependency.

Release 0.5.2 added explicit task-card edit schemas for assignee, project, folder, campaign, date, stage and ordering, including snake_case aliases and top-level edits. Agent API 0.5.1 capability `task-card-updates` resolves member IDs, validates dates and workspace access, supports clearing fields, and keeps project/folder/campaign links consistent. The `task-recovery` capability reflects the app's private 30-day recovery behavior. The new read-only `socialsuite_analytics_seo_audit_details` tool exposes the app's latest paginated SE Ranking audit drilldowns. Update the backend and restart the MCP connection after updating the connector so clients refresh their tool schemas.

### Local connector updates

For an existing local checkout, update without discarding local configuration:

```bash
git pull --ff-only
cd mcp/socialsuite
npm ci
npm run build
npm test
```

Local offline-skill users copy the current complete skill folder and restart the client's MCP connection. Existing API keys remain usable. To move to the hosted service, back up the client's existing entry, verify remote identity/discovery, then replace only its SocialSuite connection and complete OAuth. Keep local files for rollback. The maintained local entrypoint is `dist/api-key-index.js`; `src/index.ts` and the app's `agent-connectors/hermes-mcp` directory are legacy session integrations.

## Backend rollout and maintenance

Historical feature baseline: release 0.5.0 added organic social analytics, SE Ranking setup and `socialsuite_analytics_seo_credits` (136 tools at that release), with skill 1.4.0. These features require Agent API 0.5.0 with `analytics-social-organic`, `analytics-seranking` and `analytics-seo-credits`, plus app PRs #98, #99 and #107. SE Ranking uses the client's own Project API subscription and encrypted API key; never store that key in the MCP environment or skills. Earlier workflows require Agent API 0.4.0 or a compatible newer backend, plus the app's Super AI, Analytics, Image Studio and database migrations. Ads reporting requires the ads-source migration and Analytics functions from app PR #92. Prepared attachments require the attachment migration and Super AI function from app PR #91. For staging or self-hosting, confirm those backends are deployed before quoting files; the `super-ai` capability alone does not identify attachment support.

Hosted OAuth additionally uses the isolated MCP storage migration documented in the [remote runbook](docs/remote-migration.md#supabase-deployment-configuration). It is already applied in SocialSuite production and recorded in both repositories; ordinary releases do not reapply it. Keep Agent API custom-key authentication (`verify_jwt = false`) and its own API-key validation; delegated workflows authenticate the key owner as a user and apply the app's membership checks.

Attachments are prepared payloads (`name`, original byte `size`, extracted `text`, and JPEG/PNG/WebP base64 `images`), not local file uploads. See the [Super AI reference](skills/hermes/socialsuite/references/super-ai.md) for limits and model changes. Ads reports preserve account currencies and provider attribution; see the [Analytics reference](skills/hermes/socialsuite/references/analytics.md).

Before releasing either repository, run these commands from `mcp/socialsuite` against the current application checkout:

```bash
npm test
npm run check:contract -- /absolute/path/to/social-suite
npm audit --omit=dev
```

For OAuth or browser changes, also run `npx playwright install chromium` and `npm run test:browser`. After deployment, run `npm run smoke:remote` against the custom hostname; its public checks include missing and invalid credentials. The separately authorized `npm run verify:live-oauth` pilot checks a real account without paid writes. Setup, cleanup and remaining pilot boundaries are in the [migration guide](docs/remote-migration.md).

The contract check compares every public Super AI/Analytics/Reports backend action with the Agent API allowlist and MCP tool discovery/permission annotations. It also compares Analytics source choices and, when the checkout includes the attachment backend, prepared-file validation and limits. It needs a local app checkout because the application repository is private. Offline MCP tests cover validation, action forwarding, model selection, errors and signed uploads; backend routing tests cover workspace scope and write gates. GitHub CI tests Node 22/24, and Dependabot proposes dependency updates. Run `npm run smoke` separately for an authenticated production identity check; tests do not generate paid output or invite people.
