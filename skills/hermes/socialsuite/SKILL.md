---
name: socialsuite
description: Use SocialSuite MCP tools to manage workspace content, brand guides, Super AI chats and drafts, Analytics, connected and manual DIY Reports with branding, Image Studio, tasks, calendar, notes, personal notification settings, and client reviews from MCP-compatible agents.
metadata:
  version: "2.4.1"
  author: SocialSuite
  hermes:
    tags: [socialsuite, social-media, mcp, campaigns, brand-guides]
    category: social-media
---

# SocialSuite

Use this skill whenever the user asks to inspect, create, update, organize, or run AI workflows inside SocialSuite.

For [personal notification settings and teammate review emails](references/workflows.md#personal-inbox-and-notifications), check the key workspace and capabilities. Only send a review request after explicit authorization for the selected feed and teammate.

## Remote and local clients

This skill works with Claude, Codex, Hermes, ChatGPT/OpenAI clients, Perplexity Computer and other compatible MCP clients. Use discovered tool names; client prefixes differ. If `socialsuite_get_workflow_guide` is available, fetch the current overview and the relevant topic before working. Its content is the reference for the connected release; do not use stale copied references in preference to that release. Topic names: `overview`, `workflows`, `reports`, `analytics`, `super-ai`, `image-studio`, `tool-map`, `brand-guide`. Clients without local skills follow the same sequence from the MCP server instructions and guide tool description.

Remote uploads cannot read a local path. Send `fileName` and `dataBase64` to upload tools, or use the matching prepare-upload tool and PUT bytes directly from the client. Keep local stdio for clients that cannot transfer attachments. Never read server-local files through a remote tool.

For remote connection setup, use `https://mcp.socialsuite.app/mcp`. Cloud/SSH/headless clients should use the advertised RFC 8628 device flow and poll automatically after browser approval. A loopback callback on another machine cannot receive the browser return. Current Hermes supports `oauth.flow: device` and `hermes mcp login socialsuite --flow device` on the same host/profile as its gateway; use the configured server name. Desktop clients with reachable callbacks can retain browser OAuth. Reuse the user's existing key in the SocialSuite approval page or supported secure bearer settings; keep credentials and callback URLs out of chat. New keys default to Write; explicit Read and existing key permissions remain unchanged. See the repository's remote migration guide for client setup.

## First Move

Call `socialsuite_whoami` before doing SocialSuite work. Confirm the active org, account, and API key permission in your own working context, then proceed.

Tool names here are the MCP server names. Some harnesses add prefixes (for example Hermes registers `mcp_socialsuite_socialsuite_whoami`); use the discovered equivalent in your client.

Check the capability for the requested workflow. `diy-reports` covers report editing and preview links. `analytics-ai` and `calendar-task-deadlines` require Agent API 0.7.0. The references below list other requirements. Call `socialsuite_get_agent_catalog` for live model IDs and available actions. Use `superAiModels.choices` and its default for current chats. Verify the workspace and capabilities during setup without changing data or spending credits.

Use SocialSuite MCP tools directly. Do not try to click through the SocialSuite UI unless the user specifically asks for a visual check or browser-based verification.

## Tool Preference

Prefer workflow-specific tools over generic row tools:

- Workspace overview: `socialsuite_workspace_overview`
- Super AI (the current app chat workflow): read [references/super-ai.md](references/super-ai.md) for chats, Auto routing, model selection, credit quotes, generation, public post analysis, connected benchmarks, research, draft revisions, saving, undo and sharing.
- Analytics: read [references/analytics.md](references/analytics.md) for source-specific dashboards, GA4 key events, provisional totals, paid Analytics AI answers and Windsor breakdowns, client/source setup, SEO credits and data interpretation.
- DIY Reports: read [references/reports.md](references/reports.md) before building, editing or sharing. Complete requested draft reports from one prompt: discover catalog metrics including individual GA4 key events, use compatible connected dimensions, save, wait for source jobs and verify the resolved draft. Connected keyword rows require reports-keyword-rows; server verification requires reports-preview. Follow the reference for snapshots and unsupported dimensions. Use `socialsuite_reports_share` for the sign-in-free report preview.
- Create/find project: `socialsuite_ensure_project`
- Create/find folder: `socialsuite_ensure_folder`
- Create/find campaign: `socialsuite_ensure_campaign`
- Brand Guide: read [references/brand-guide.md](references/brand-guide.md) for current briefs, safe website review, private documents, selective updates, history, uploads and explicit compilation.
- Brand website setup: `socialsuite_setup_brand_from_website`
- Brand bundle verification: `socialsuite_get_brand_bundle`
- Campaign AI mission: `socialsuite_start_campaign_mission`
- AI artifact polling: `socialsuite_wait_for_ai_artifact`
- Regular content/task/calendar/note creation: use the matching `socialsuite_create_*` tool
- Post/ad image generation: `socialsuite_generate_content_image`
- Standalone Image Studio: read [references/image-studio.md](references/image-studio.md) for image generation/editing, prompt tools, uploads, collections, favorites, and campaign drafts.
- Task references: `socialsuite_list_task_attachments`, `socialsuite_upload_task_attachment`, and `socialsuite_set_task_attachments`; read the attachment workflow before editing reference lists.
- Team membership: `socialsuite_update_team_member_role` and `socialsuite_remove_team_member` use membership IDs from `socialsuite_list_team`.
- Tasks: check `task-board-v2` for checklists, repeats and `socialsuite_bulk_update_tasks`. Selection alone is read-only. Follow the [task workflow](references/workflows.md#tasks-and-calendar) and use `socialsuite_list_tasks`, `socialsuite_update_task`, `socialsuite_move_task`, task comment tools, and task stage tools
- Calendar: use `socialsuite_list_calendar_events` for events and `socialsuite_list_task_deadlines` for dated tasks. See [Tasks and Calendar](references/workflows.md#tasks-and-calendar).
- Notes: use `socialsuite_list_notes`, `socialsuite_create_note`, `socialsuite_update_note` and `socialsuite_delete_note`. See [Notes](references/workflows.md#notes) for private links and collaborative editing.
- Password Vault: `socialsuite_list_vault_credentials`, `socialsuite_create_vault_credential`, `socialsuite_update_vault_credential`, `socialsuite_delete_vault_credential`
- Feed Monitor: `socialsuite_list_feed_monitor` and matching feed folder/post tools
- Client Portal: `socialsuite_list_client_portal` and matching portal client/feed/review/comment tools
- Team/account/settings: `socialsuite_list_team`, invite/revoke tools, account profile tools and account API key tools. See [AI Agents and Credits](references/workflows.md#ai-agents-and-credits) for the balance, monthly renewals and Activity log.
- AI customization/history: `socialsuite_list_ai_agents`, custom agent tools, workflow tools, and `socialsuite_delete_ai_run`

Use generic table tools only when no specific workflow tool exists:

- `socialsuite_list_table_rows`
- `socialsuite_get_table_row`
- `socialsuite_create_table_row`
- `socialsuite_update_table_row`
- `socialsuite_delete_table_rows`

## Non-Negotiable Workflows

When the user asks to set up a brand guide from a website, use `socialsuite_setup_brand_from_website`. On Agent API 0.8.0, this tool researches and compiles a newly created guide, but returns existing matching guides for review without overwriting fields or saved knowledge. Check the Brand Guide reference and required capabilities first. After it completes, verify that the returned `knowledgeDocument` exists and is ready or contains markdown.

For Super AI or the current app AI experience, use the Super AI quote/send workflow. Super AI uses discovered model IDs, `deep: true` for Deep Work, and research providers `tavily` or `sonar` (Perplexity). The following mission settings apply only when the user wants the older campaign mission workflow.

When the user asks for a legacy campaign mission in Deep Work, use `socialsuite_start_campaign_mission` with:

- `workMode: "deep"`
- `modelPreference: "deepseek"` when they ask for DeepSeek
- `researchProvider: "tavily"` when they ask for Tavily

Use the campaign mission tool for both Instant and Deep Work. The old session connector's `socialsuite_start_ai_mission` is not exposed by the API-key connector.

When the user asks to create AI campaign output, start the mission and poll with `socialsuite_wait_for_ai_artifact` or set `waitForArtifact: true`. Show the artifact summary before committing. Commit with `socialsuite_commit_ai_artifact` only when the user clearly asks to commit or has already authorized automatic commit.

When the user asks to generate images for approved posts or ads, use `socialsuite_generate_content_image` for each target social post or social ad content item. Prefer `useBrandGuide: true` unless the user explicitly asks not to use the Brand Guide. Pass `aspectRatio` when the user asks for a size or format such as square, portrait, story, reel, or landscape. Pass `visualGuide` when the user wants the image prompt/visual direction revised, and keep `updateVisualGuide: true` so SocialSuite stores the new prompt with the draft.

## Feature Coverage

For detailed workflows and feature mapping, read [references/workflows.md](references/workflows.md) when planning a multi-step SocialSuite task.

For table/tool mapping, read [references/tool-map.md](references/tool-map.md) when you need to use generic row tools or handle a feature not covered by a specific workflow tool.

## Safety

SocialSuite MCP actions use the configured SocialSuite API key and can affect real data. Read keys are inspection-only. Write keys can create projects, commit AI artifacts, generate images, edit brand guides, invite people, edit portal/client-facing review flows, and spend AI credits.

Password Vault tools redact encrypted passwords by default. Only request encrypted password values when the user explicitly needs credential migration or inspection. Prefer `encryptedPassword` unless the deployed Agent API has the same vault encryption key as the app.

Summarize the requested result and important IDs after completing the workflow. Never expose API keys, signed upload tokens, or temporary user sessions in summaries.
