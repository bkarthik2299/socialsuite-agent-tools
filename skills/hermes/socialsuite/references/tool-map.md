# SocialSuite MCP Tool Map

## Preferred Tools

| Goal | Tool |
| --- | --- |
| Identify account/org | `socialsuite_whoami` |
| Discover current models/actions | `socialsuite_get_agent_catalog` |
| Super AI model selection | Discover `socialsuite_get_agent_catalog` choices and verify the resolved `socialsuite_super_ai_quote` model. See [super-ai.md](super-ai.md#model-selection-and-auto-routing) |
| Super AI chats, research, drafts and saving | `socialsuite_super_ai_*`; see [super-ai.md](super-ai.md) |
| Public post analysis and connected benchmarks | Include links in `socialsuite_super_ai_quote` prompt or pageUrl. Inspect `social` before paid send. Read [social research](super-ai.md#public-posts-and-connected-benchmarks). |
| Super AI image/document context | Prepared `attachments` on `socialsuite_super_ai_quote`; see [super-ai.md](super-ai.md) |
| Verify a date range and KPI | Match `socialsuite_reports_get` bindings to `socialsuite_reports_data` and `socialsuite_analytics_dashboard`. See [reports.md](reports.md#check-a-reported-discrepancy) |
| GA4 key event counts and connected columns | `socialsuite_analytics_dashboard` with `ga4_key_events`, then `socialsuite_reports_catalog` and `socialsuite_reports_data` |
| Analytics clients, sources and reports | `socialsuite_analytics_*`; see [analytics.md](analytics.md) |
| Construct and edit DIY Reports | `socialsuite_reports_list`, `socialsuite_reports_get`, `socialsuite_reports_save`; see [reports.md](reports.md) |
| Report table orientation | `socialsuite_reports_save` with dataset `layout` set to `horizontal` or `transposed` (Vertical); image snapshots always stay vertical |
| Discover source/account metrics and refresh report data | `socialsuite_reports_catalog`, `socialsuite_reports_data`, `socialsuite_reports_refresh` |
| Report logos and colour theme | `socialsuite_reports_defaults`, `socialsuite_reports_branding_assets`, `socialsuite_reports_upload_logo`, then `socialsuite_reports_save` |
| Report copies, versions and explicit public sharing | `socialsuite_reports_duplicate`, `socialsuite_reports_version`, `socialsuite_reports_share` (report URL, vertical image URL and message), `socialsuite_reports_revoke` |
| Analytics AI analysis or shareable answer | `socialsuite_analytics_ai_ask` |
| Google Ads / Meta Ads performance | Analytics workflow with `source: "google_ads"` / `"meta_ads"`; reports do not modify live ads |
| Organic social analytics | Existing Analytics workflow with exact platform source IDs; see [analytics.md](analytics.md) |
| SE Ranking setup and reporting | `socialsuite_analytics_connect_source` with `source: "seo"` and private `apiKey`, then resources/map/dashboard |
| SE Ranking API quota | `socialsuite_analytics_seo_credits` with client and connection IDs; read-only |
| SE Ranking audit drilldowns | `socialsuite_analytics_seo_audit_details` with dashboard mapping/report IDs; read-only, paginated |
| See workspace state | `socialsuite_workspace_overview` |
| Create/find project | `socialsuite_ensure_project` |
| Create/find folder | `socialsuite_ensure_folder` |
| Create/find campaign | `socialsuite_ensure_campaign` |
| Get project context | `socialsuite_get_project_context` |
| Set up brand from website | `socialsuite_setup_brand_from_website` |
| Inspect brand guide/knowledge | `socialsuite_get_brand_bundle` |
| Create content draft | `socialsuite_create_content_item` |
| Manage content draft | `socialsuite_create_content_item`, `socialsuite_update_content_item`, `socialsuite_delete_content_item` |
| Generate post/ad image | `socialsuite_generate_content_image` |
| Bulk task changes | `socialsuite_bulk_update_tasks` with explicit IDs and a shared stage, due date or assignee |
| Manage tasks | `socialsuite_list_tasks`, `socialsuite_create_task`, `socialsuite_update_task`, `socialsuite_move_task`, `socialsuite_delete_task` |
| Manage task comments/stages | `socialsuite_add_task_comment`, `socialsuite_delete_task_comment`, `socialsuite_mark_task_comments_read`, `socialsuite_save_task_stages` |
| Manage calendar | `socialsuite_list_calendar_events`, `socialsuite_create_calendar_event`, `socialsuite_update_calendar_event`, `socialsuite_delete_calendar_event` |
| Calendar task deadlines | `socialsuite_list_task_deadlines`, `socialsuite_update_task` |
| Manage notes and get private workspace links | `socialsuite_list_notes`, `socialsuite_create_note`, `socialsuite_update_note`, `socialsuite_delete_note` |
| Manage Password Vault | `socialsuite_list_vault_credentials`, `socialsuite_create_vault_credential`, `socialsuite_update_vault_credential`, `socialsuite_delete_vault_credential` |
| Manage Feed Monitor | `socialsuite_list_feed_monitor`, feed folder/post create/update/delete tools |
| Manage Client Portal | `socialsuite_list_client_portal`, portal client/feed/review/comment tools |
| Manage team/account | `socialsuite_list_team`, `socialsuite_invite_team_member`, `socialsuite_revoke_team_invite`, account profile/API key tools |
| Check AI credit balance, allowance and period | `socialsuite_list_ai_credits` |
| Manage AI agents/workflow | `socialsuite_list_ai_agents`, custom agent create/edit/delete tools, `socialsuite_save_ai_workflow` |
| Start campaign AI mission | `socialsuite_start_campaign_mission` |
| Poll AI run | `socialsuite_wait_for_ai_artifact` |
| Commit AI artifact | `socialsuite_commit_ai_artifact` |
| Cancel AI mission | `socialsuite_cancel_ai_mission` |
| Delete AI history | `socialsuite_delete_ai_run` |
| Studio library/jobs | `socialsuite_list_studio_library`, `socialsuite_get_studio_job`, `socialsuite_start_studio_job` |
| Studio uploads | `socialsuite_upload_studio_image`, `socialsuite_prepare_studio_upload` |
| Studio organization | `socialsuite_create_studio_collection`, `socialsuite_delete_studio_collection`, `socialsuite_favorite_studio_asset`, `socialsuite_organize_studio_asset`, `socialsuite_delete_studio_asset` |
| Task references | `socialsuite_list_task_attachments`, `socialsuite_upload_task_attachment`, `socialsuite_prepare_task_attachment_upload`, `socialsuite_set_task_attachments` |
| Team membership | `socialsuite_update_team_member_role`, `socialsuite_remove_team_member` |

## Current brand and personal workflows

Read [brand-guide.md](brand-guide.md) for the Brand Guide v2 tools, private documents, free live brief and explicit compilation. Use `socialsuite_list_note_pins` / `socialsuite_set_note_pinned`, `socialsuite_prepare_note_image_upload` / `socialsuite_upload_note_image` / `socialsuite_list_note_images`, `socialsuite_list_notifications` / `socialsuite_mark_notifications_read`, and `socialsuite_get_credit_activity` for the corresponding current app features. Check capabilities first. Use `socialsuite_get_notification_settings` and `socialsuite_set_notification_preference` for the connected person's workspace choices. Use `socialsuite_request_review_email` only for an authorized teammate and feed. See [notification workflows](workflows.md#personal-inbox-and-notifications). Pins, notification settings, recipient inbox rows, private files and credit ledgers are intentionally not exposed as generic tables.

## Generic Tools

Use these scoped API-key tools only when a preferred tool does not fit:

- `socialsuite_list_table_rows`
- `socialsuite_get_table_row`
- `socialsuite_create_table_row`
- `socialsuite_update_table_row`
- `socialsuite_delete_table_rows`

Generic tools expose allowlisted tables, not unrestricted SQL.

## Common Tables

| Feature | Tables |
| --- | --- |
| Projects | `projects` |
| Folders | `folders` |
| Campaigns | `campaigns` |
| Content | `content_items` |
| Content media | `content_items.payload.mediaAssets`, `content_items.payload.generatedImages`, `campaign-media` storage bucket |
| Tasks | `tasks`, `task_stages`, `task_comments`, `task_comment_reads` |
| Calendar | `calendar_events` |
| Notes | `notes` |
| Brand Guide | `brand_guides`, `brand_colors`, `brand_fonts`, `brand_logos`, `brand_logo_rules`, `brand_mood_images`, `brand_knowledge_documents` |
| Feed Monitor | `feed_folders`, `feed_posts` |
| Client Portal | `portal_clients`, `portal_feeds`, `portal_review_posts`, `portal_comments`, `portal_review_events` |
| Password Vault | `vault_credentials` |
| AI | `ai_agents`, `ai_agent_versions`, `ai_agent_workflow_steps`, `ai_runs`, `ai_run_steps`, `ai_run_events`, `ai_artifacts`, `ai_run_approvals`, `ai_run_documents`, `ai_credit_accounts` |
| Organization | `organizations`, `org_members`, `org_tools`, `tool_registry` |
| API Keys | `account_api_keys` through `account-api-keys` function, not generic table tools |

## AI Context Keys

`socialsuite_start_campaign_mission` handles these for you. The old session connector's `socialsuite_start_ai_mission` is not available in API-key mode. The campaign tool generates context such as:

```json
{
  "context": {
    "workMode": "deep",
    "aiModelId": "deepseek/deepseek-v4-pro",
    "researchProvider": "tavily",
    "researchProviderName": "Tavily",
    "researchModel": null
  }
}
```

For Instant DeepSeek:

```json
{
  "context": {
    "workMode": "instant",
    "aiModelId": "deepseek/deepseek-v4-flash"
  }
}
```

For Perplexity research in Deep Work:

```json
{
  "context": {
    "workMode": "deep",
    "researchProvider": "perplexity",
    "researchProviderName": "Perplexity",
    "researchModel": "perplexity/sonar-pro"
  }
}
```
