# SocialSuite Workflows

## Workspace Orientation

Start with `socialsuite_whoami`, then use `socialsuite_workspace_overview` when the user asks what exists or gives a vague request. Use `socialsuite_get_project_context` after you know the project.

SocialSuite structure:

`organization -> projects -> folders -> campaigns -> content_items`

Global and supporting features include tasks, calendar events, notes, brand guides, feed monitor, client portal review, AI missions, team/org settings, and AI credits.

## Projects, Folders, Campaigns

To create a normal workspace path:

1. `socialsuite_ensure_project`
2. `socialsuite_ensure_folder`
3. `socialsuite_ensure_campaign`

Use exact names from the user. If the user does not name a folder, use a practical folder name such as `Campaigns`, `General`, or the campaign theme. Campaign types are:

- `socials`
- `google-ad`
- `meta-ad`
- `blogs`

Use `deadline` only when the user gives a date or the brief contains a clear end date.

## Content Items

Use `socialsuite_create_content_item` for drafts inside a campaign.

Content item types:

- `social-post`
- `google-ad`
- `social-ad`
- `blog`

Keep payloads type-specific:

- Social posts: `caption`, `hashtags`, `platforms`, `scheduledDate`, `creativeBrief`, `visualGuide`
- Google ads: `keywords`, `finalUrl`, `path1`, `path2`, `headlines`, `descriptions`, `callouts`
- Social ads: `platform`, `primaryText`, `headline`, `description`, `cta`, `destinationUrl`, `visualGuide`, `scheduledDate`
- Blogs: `title`, `slug`, `excerpt`, `metaTitle`, `metaDescription`, `keywords`, `outline`, `publishDate`

For a rename, pass only `updates.name` to `socialsuite_update_content_item`. A payload update replaces the entire stored payload. For a carousel reorder, read the full existing item first and preserve every media reference and slide-specific field. Reorder existing slides without re-uploading images. Use the editor if the complete payload is unavailable. Verify the saved order and name.

## Post And Ad Image Generation

Use `socialsuite_generate_content_image` when the user asks to generate images, visuals, creatives, media, carousel slides, or ad/post artwork for a social post or social ad.

The tool works on an existing `contentItemId`. If the user just approved an AI artifact, commit it first with `socialsuite_commit_ai_artifact`, then use the returned or listed content item IDs.

Default behavior:

- `useBrandGuide: true` unless the user explicitly says not to use the Brand Guide.
- `updateVisualGuide: true` when passing a revised `visualGuide`.
- `replaceExistingImages: false` so previous generated images stay in history while the newest generated media becomes the active media.

Aspect ratio mapping:

- Square, default feed image -> `1:1`
- Instagram/Facebook feed portrait, tall feed creative -> `4:5`
- Story, reel, vertical video/image creative -> `9:16`
- Landscape, banner-like, wide creative -> `16:9`

Use `visualGuide` when the user says to change the image prompt, visual direction, concept, layout, text-on-image rule, background, style, or composition. The tool stores the new visual guide on the draft.

Use `brandGuideId` when the user names a specific brand guide. Otherwise the API chooses the guide attached to the project, falling back only to a workspace-wide guide (`project_id` is null), never another project's guide. Use `selectedLogoId` only when the user asks for a specific saved logo variant.

The tool charges AI image credits through the app's normal image-generation flow. If credits are low or missing, report the exact error and do not retry repeatedly.

## Brand Guides

Read [brand-guide.md](brand-guide.md) before brand work. It covers the current four-tab editor, the free structured brief, website review, private document uploads/AI reads, selective version-checked edits, field history and explicit knowledge compilation. Existing guide IDs/project links and saved knowledge must be preserved.

## AI Campaign Missions

For the current Super AI chat experience, read [super-ai.md](super-ai.md) and use the quote/send workflow. Use `socialsuite_start_campaign_mission` when the user requests the older Brief to Campaign mission workflow or is continuing an existing mission.

Important mappings:

- User says "Deep Work" -> `workMode: "deep"`
- User says "Instant" -> `workMode: "instant"`
- User says "DeepSeek" -> `modelPreference: "deepseek"`
- User says "Claude" or "Anthropic" -> `modelPreference: "anthropic"`
- User says "Tavily" -> `researchProvider: "tavily"`
- User says "Perplexity" -> `researchProvider: "perplexity"`

If the user asks for Deep Work, never omit `workMode: "deep"`. If the user asks for DeepSeek + Tavily, include both in the same campaign mission tool call.

Include IDs when available:

- `projectId`
- `folderId`
- `campaignId`
- `brandGuideId`
- `brandKnowledgeDocumentId`

After starting, poll with `socialsuite_wait_for_ai_artifact` unless the user only wanted the run started. When an artifact appears, summarize strategy, content counts, and any notable warnings. Do not commit until approval unless the user explicitly authorized commit.

## Tasks And Calendar

Check `task-board-v2` (Agent API 0.9.0) before using the following features. On older backends report missing capabilities and avoid generic table writes.

- Read all needed pages of `socialsuite_list_tasks` using `offset` from `nextOffset` until null. Match search terms against title, description and checklist text. Use IDs to distinguish duplicate titles. Resolve the current stage list before a move. Never infer completion from column order, a translated label or a checkbox. Card circles select only. Compact mode and collapsed columns are local display settings.
- For open deadlines compare date-only values in the user's local calendar and exclude `done`. Keep undated work separate. A quick task needs only a title and the intended stage ID. Preserve brief text, URLs, **bold**, _italic_ and bullet lines.
- For a checklist edit, read the task first. Pass the entire ordered array as `checklist`, for example `[{"text":"Review artwork","done":true},{"text":"Publish","done":false}]`. Preserve untouched rows. Use `[]` only to clear the list. Checking an item never moves the card.
- To schedule an open task, supply `dueDate` and `repeatRule` (`daily`, `weekly` or `monthly`). To stop, set `repeatRule` to null before or with clearing the date. A transition to stage ID `done` transfers the schedule to a new open task based on the previous due date. The completed history remains, checklist items reset, and comments and attachments stay behind. Verify the successor by listing tasks. Never create a second copy or assume reopening cancels it. If the board has no `done` stage explain that automatic advancement is unavailable.
- For authorized bulk changes, resolve the intended set before writing. Call `socialsuite_bulk_update_tasks` with 1–100 distinct `taskIds` and `updates` containing only `status`, `dueDate` or `assigneeId`. Never expand a selection to the entire board. Verify returned IDs, values and `missingIds` before reporting completion or retrying. Assignment and date changes can notify members.

Use `socialsuite_create_task` for project, folder, or campaign tasks. Link as many IDs as are known.

Use `socialsuite_list_tasks` before complex task changes so you can see custom stages, assignees, comments, and read markers.

Use:

- `socialsuite_update_task` to edit title, description, status, due date, links, assignee, or order.
- `socialsuite_move_task` to move between custom stages.
- `socialsuite_save_task_stages` to rename/reorder task columns.
- `socialsuite_add_task_comment`, `socialsuite_delete_task_comment`, and `socialsuite_mark_task_comments_read` for task discussion.

For card edits, require backend capability `task-card-updates`. Use `members[].userId` from `socialsuite_list_tasks` as `assigneeId`; the separate `id` identifies the workspace membership. The backend also resolves membership IDs within the active workspace. Do not guess a person's ID or pass their display name. Project, folder and campaign fields also take IDs from workspace/context tools.

Example: `socialsuite_update_task({"taskId":"<task-id>","updates":{"assigneeId":"<member-user-id>","projectId":"<project-id>","dueDate":"2026-11-15"}})`. Editable fields are `title`, `description`, `status` (stage ID, including custom stages), `dueDate`, `projectId`, `folderId`, `campaignId`, `assigneeId`, `sortOrder`, `checklist` and `repeatRule`. Snake_case aliases and top-level editable fields are also supported. Omitted fields stay unchanged; `null` or an empty string clears optional fields. Dates must be real `YYYY-MM-DD` calendar dates. Never send empty updates or unknown field names.

Selecting a campaign fills its folder and project; selecting a folder fills its project and clears the previous campaign. Selecting only a project clears folder/campaign links. Supply matching parent and child IDs together when retaining a specific hierarchy. Conflicting links are rejected. Read the returned task and verify the requested attributes; do not report success from an HTTP status alone. Deleting tasks and replacing stages use the app's private 30-day recovery behavior.

Use `socialsuite_create_calendar_event` only when a campaign ID is known. Calendar event `type` should match the campaign type. Use `socialsuite_list_calendar_events` for date range views, and update/delete tools for changes.

For a complete calendar agenda, check scheduled content and task deadlines alongside campaign events. Use the content payload's `scheduledDate` for social posts and Meta ads, `startDate` for Google ads and `publishDate` for blogs. Respect the requested month and local dates. A date change belongs on the original item. Avoid duplicate calendar events for content that already appears automatically.

For task deadlines in Calendar, check `calendar-task-deadlines` and call `socialsuite_list_task_deadlines` with inclusive `from` and `to` dates. Use `nextOffset` to continue. Change a deadline by updating its original task's `dueDate`. For older compatible backends, read active tasks and filter by `due_date`. Deleted-task and stage recovery is an operator workflow in the app backend.

On notification-enabled backends, assigning a task to another member or changing their due date can notify the assignee. Posting a comment or reply can notify the assignee or parent comment author. Use the browser's task editor to select a member for an explicit `@` mention. Typed `@name` in an MCP comment is plain text. Recipients open or mark notifications read from the app's header inbox. `socialsuite_mark_task_comments_read` updates task discussion read markers only.

## Notes

Use `socialsuite_create_note` for planning notes, research notes, or internal summaries. Link to `projectId` when the note belongs to a project. Use `socialsuite_list_notes`, `socialsuite_update_note`, and `socialsuite_delete_note` for note management.

Use the returned `noteUrl` to open the note or share it with someone who already has access to its workspace. For custom Agent API hosts, configure `SOCIALSUITE_APP_URL` to get links for that instance. The browser's Notes editor supports live autosave, mergeable body edits, editor presence and cursors.

When changing only the title or project, send only those fields in `updates`. An MCP edit with `updates.content` replaces the whole BlockNote document and can reset the collaboration history. Read the current note before an intentional replacement. Use the browser editor for live co-editing. Treat collaboration state and revision fields as internal app metadata.

The app displays the note creator beside the save status; preserve `created_by` and do not infer authorship from the last editor. Personal pins affect only the signed-in user's ordering, not shared note content. With capability `note-pins`, use `socialsuite_list_note_pins` (follow nextOffset) and `socialsuite_set_note_pinned` for the key owner only. `list_notes` still returns update-time order; combine the pin IDs in the client. A write key is required for pin changes; workspace viewers may change their own pins without editing shared notes.

The browser editor supports image paste and uploads of nonempty PNG, JPEG, GIF, WebP and AVIF files up to 10 MB. Stored `note-image:` references resolve to temporary signed URLs for authorized viewers. Preserve those references when retaining image blocks; do not replace them with expiring URLs or invent storage paths. With capability `note-images`, use `socialsuite_upload_note_image` or prepare a signed upload with `socialsuite_prepare_note_image_upload` and PUT the bytes. These return a stable reference without changing the body. `socialsuite_list_note_images` resolves only images actually present in that scoped note. Add a BlockNote image block only as an intentional content replacement after reading current content; use the browser for live co-editing. Studio/task upload tools do not create Notes references. Hyperlinks are styled distinctly in the editor; keep link targets when editing rich text.

## Feed Monitor

Use dedicated Feed Monitor tools:

- `socialsuite_list_feed_monitor`
- `socialsuite_create_feed_folder`
- `socialsuite_update_feed_folder`
- `socialsuite_delete_feed_folder`
- `socialsuite_create_feed_post`
- `socialsuite_update_feed_post`
- `socialsuite_delete_feed_post`

Use these for saved inspiration and monitored posts. Store source URLs and Open Graph metadata when available.

## Client Portal

Review cards can show platform-specific previews and ordered slides. Check the expanded preview for the full image. The client portal hides Pending Review badges. Use the recorded status and comment author for review history. Never infer approval from a missing badge or a collapsed card.

Use dedicated Client Portal tools:

- `socialsuite_list_client_portal`
- `socialsuite_create_portal_client`
- `socialsuite_update_portal_client`
- `socialsuite_delete_portal_client`
- `socialsuite_create_portal_feed`
- `socialsuite_delete_portal_feed`
- `socialsuite_create_portal_review_post`
- `socialsuite_request_review_email` for an [authorized teammate review](#request-a-teammate-review)
- `socialsuite_update_portal_review_status`
- `socialsuite_add_portal_comment`
- `socialsuite_delete_portal_review_post`

Be careful with portal actions because they affect client-facing review flows. Prefer reading existing rows unless the user explicitly asks to create or update portal data.

## Team And Settings

Use:

- `socialsuite_list_team` for members and pending invites.
- `socialsuite_invite_team_member` to create invite links or send invite emails.
- `socialsuite_revoke_team_invite` to revoke pending invites.
- `socialsuite_get_account_profile` and `socialsuite_update_account_profile` for account profile fields.
- `socialsuite_list_account_api_keys`, `socialsuite_create_account_api_key`, and `socialsuite_revoke_account_api_key` for Agent API keys.
- `socialsuite_list_ai_credits` to check available AI credits.
- `socialsuite_list_micro_tools` to inspect enabled micro-tools.

Do not change organization roles or settings unless the user explicitly asks and the intended user/email/org is unambiguous.

## Personal inbox and notifications

With capability `notifications`, use `socialsuite_list_notifications` (optionally unreadOnly, follow nextOffset) and `socialsuite_mark_notifications_read` with explicit IDs. These access only the key owner's recipient rows within the key workspace. The browser inbox can span workspaces; MCP deliberately stays workspace-scoped. Write-key viewers may mark their own inbox items read. These tools do not send notifications or mark task discussion read; keep using `socialsuite_mark_task_comments_read` for task read markers.

### My Account → Notification Settings

With `notification-settings`, read `socialsuite_get_notification_settings` before making changes. Preferences are personal to the current key owner and workspace. A write key is required even for a viewer changing their own preferences.

- Use `socialsuite_set_notification_preference` with one returned `kind`, `channel` (`email` or `in_app`) and boolean `enabled`. For “pause email notifications”, use `{"kind":"channels","channel":"email","enabled":false}`. For “keep mentions in the app”, use `{"kind":"task_mention","channel":"in_app","enabled":true}`. Never unmute an entire channel implicitly.
- The channels row overrides individual settings. Restore a channel by enabling it. This preserves saved selections. Null in_app means email only. Task and Team entries support both channels. Member joins and general task comments default to in-app only. Content, reports and Monday summaries are email only. Reconnect and low-credit preferences are admin-only.
- Read back the change and distinguish saved preferences from delivery. Security and invitation messages remain separate. Existing inbox history is unaffected. Deadline summaries run daily at 09:00 India time and weekly summaries on Monday. Automatic delivery requires the app's email rollout. Do not handle SMTP credentials or change another member's preferences.

The app queues published report notices for the creator and approval or change feedback for the recorded submitter when available. Weekly summaries cover completed tasks updated last week and open work due this week. Low-credit alerts use a 10% threshold. An integration alert requires a reconnect status. Do not assume a failed payment from a credit alert. Existing client share links stay separate from teammate notifications. Auth links, account confirmation and password reset remain browser workflows. Direct support questions to [Help & Support](mailto:karthik@socialsuite.app).

### Request a teammate review

With `review-request-email`, a write key and an admin or editor role, use `socialsuite_list_client_portal` to identify the feed with pending posts and `socialsuite_list_team` to resolve another editor or admin. Only after explicit approval for that recipient and feed, call `socialsuite_request_review_email` with `feedId`, the teammate's `userId` as `reviewerId`, and `confirm: true`. This is separate from approving content or sharing a client link externally. Never pass a membership ID or arbitrary email. A request is limited to one per feed and reviewer per UTC day. Report `queued_or_already_requested` or `unavailable` accurately. Never claim receipt from a queue response or retry via another channel.

## Browser workflows

Live Notes co-editing/presence, browser exports and clipboards, visual previews, sign-in/password recovery, organization switching and billing remain app/client workflows. The [feature audit](https://github.com/bkarthik2299/socialsuite-agent-tools/blob/main/docs/feature-audit-2026-12-13.md) records the full coverage and remaining boundaries. Do not emulate them through generic writes or change the workspace of an existing key.

## Password Vault

Use Password Vault tools, not generic table writes:

- `socialsuite_list_vault_credentials`
- `socialsuite_create_vault_credential`
- `socialsuite_update_vault_credential`
- `socialsuite_delete_vault_credential`

By default, list results omit encrypted passwords. Only request `includeEncryptedPassword: true` when the user explicitly asks for credential migration or auditing. Creating/updating with plain `password` requires the deployed Agent API to have the same vault encryption key as the app; otherwise use `encryptedPassword`.

Vault folders correspond to workspace projects, not the campaign `folders` table or a separate vault folder entity. Read projects with `socialsuite_list_projects` and match each credential's `project_id`. Create an entry in a project with `projectId`; move an existing entry with `socialsuite_update_vault_credential` and `updates: { "projectId": "<project-id>" }`. Clear it with `updates: { "projectId": null }` for Unassigned. Omit the field to retain its current assignment, and do not resend passwords when only moving an entry. The app also displays credentials whose project is no longer available under Unassigned. Verify the returned `project_id`. List results are limited (up to 250) and do not support a project filter or pagination; do not claim a complete inventory when the limit is reached.

## AI Agents And Credits

Use `socialsuite_list_ai_credits` to check `creditAccount.credits_remaining`, `monthly_allowance` and `period_started_at`. On renewal-enabled backends, credits renew on the first day of each UTC month. Use the workspace **Activity log** (`/activity`) for daily totals, itemized charges, pending holds and past months. The balance tool does not return the ledger. With capability `credit-activity`, use `socialsuite_get_credit_activity` with `month: "YYYY-MM-01"` and zero-based `page` for the same 25-entry monthly ledger as the app, including actor attribution, daily totals and pending holds. Follow total/page counts. It uses the key workspace and the owner's authenticated membership checks, not an unrestricted service-role ledger read. Analytics AI completion receipts and SE Ranking API quota are covered in the [Analytics reference](analytics.md).

Use `socialsuite_list_ai_agents` before changing AI agents or workflows. Built-in agents cannot be deleted. Use the dedicated AI agent tools to create, edit, delete or reorder custom workspace agents.

## Generic Tables

Use generic table tools only when no workflow-specific tool fits:

- `socialsuite_list_table_rows`
- `socialsuite_get_table_row`
- `socialsuite_create_table_row`
- `socialsuite_update_table_row`
- `socialsuite_delete_table_rows`

Generic tools are workspace scoped by the Agent API and should still be treated as advanced tools.

## Task reference attachments

Create the task first, then read `socialsuite_list_task_attachments` for its references and `updatedAt`. Use `socialsuite_upload_task_attachment` with `taskId` and absolute local `filePath`. The file is uploaded but not yet attached. Append the returned `attachment` to the current list and call `socialsuite_set_task_attachments` with `expectedUpdatedAt` from the read. Preserve existing references. Each file must be nonempty and at most 10 MB; a task allows 12 references.

For other clients, use `socialsuite_prepare_task_attachment_upload`, upload bytes to its signed URL, then save the returned metadata. Do not persist signed URLs or tokens. To remove a reference, save the latest list without the requested entry; this detaches it without deleting stored bytes. On a concurrency conflict, reread and merge the requested change before retrying. Reads return fresh one-hour signed URLs.

## Team role changes and removal

Read `socialsuite_list_team` and identify the intended member using their email/name. Pass the membership `id` as `memberId`, not `userId`. `socialsuite_update_team_member_role` accepts `admin`, `editor`, or `viewer`. `socialsuite_remove_team_member` removes workspace membership. Both require an admin account with a write API key. The app rejects self role changes and self removal. Do not use generic `org_members` writes.

## Standalone Image Studio

Read [image-studio.md](image-studio.md) for generation, reference uploads, image edits, prompt tools, job polling, collections, favorites, and campaign draft placement.

## DIY Reports

Use the dedicated `socialsuite_reports_*` workflow and [reports.md](reports.md) for tables, connected metrics, formulas, KPI targets, charts, branding and client-facing previews. Reports belong to an Analytics client. Save edits and share a preview as separate actions.

## Browser Navigation

Use browser/UI navigation only for visual confirmation. For actual work, use MCP tools. MCP actions are more reliable than clicking through the UI.
