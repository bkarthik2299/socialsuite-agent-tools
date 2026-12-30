# Social Suite feature audit, 30 December 2026

Reviewed app 8db239e (#210) through 9e7efb3 (#214) against tools 9195218 (#50). The [route inventory](feature-audit-2026-12-13.md) and [previous audit](feature-audit-2026-12-28.md) remain applicable. App.tsx, API handlers, permission gates, migrations and entitlements are unchanged. The shared model catalog changed. Both deployed agent-api and super-ai include the new catalog.

| Change and source | Operation and contract | Coverage and checks |
| --- | --- | --- |
| #211 SuperAI.tsx, ChoiceSelect, SocialPosts | Start chats, inspect responses, manage personal flags and chat context via super_ai_create, thread, request, state and configure in agent_extensions | Covered by super-ai and extensions fixtures. Menus, animation and reading layout stay in the app. |
| #212 ai_model_catalog.ts, super_ai_model.ts | get_agent_catalog returns superAiModels.choices and default. super_ai_quote accepts a model string and returns the resolved choice before authorized send. | Updated discovery, super-ai and tool-map for routing order, manual choices and history. Tested model selection, invalid inputs, permissions, guide packaging and schema discovery. Legacy mission models remain separate. |
| #213 Calendar.tsx, Tasks.tsx, taskStageColors.ts | Read deadlines with list_task_deadlines and edit tasks with update_task. | Existing tool-map and deadline fixtures cover the operations. Month navigation and stage colours are browser controls. |
| #214 reports.css, analytics-providers.test.ts | Preview saved data with reports_data.presentation. Match reports_get columns against analytics_dashboard detail ga4_key_events with inclusive dates. | Updated reports and tool-map for manual text, event definitions and incomplete data. Dashboard fixtures verify both periods and forwarding. Desktop width remains app-only. |

The contract check covers 177 tools and 111 direct routes. Existing scoped actions cover these workflows. No new paid action, key scope, backend release, bootstrap change or migration is required. Local protocol and browser fixtures do not establish production account access.
