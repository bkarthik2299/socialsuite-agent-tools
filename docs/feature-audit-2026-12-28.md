# Social Suite feature audit, 28 December 2026

The previous connector release covered app PR #209 (`d0e84dc`). App PR #210 (`8db239e`) extends Super AI. The app route list is unchanged. The existing [route inventory](feature-audit-2026-12-13.md) and newer tool map cover the other surfaces. Browser previews, provider configuration and worker internals remain outside MCP.

| Operation | App evidence | Connector and guide coverage | Verification |
| --- | --- | --- | --- |
| Analyse public posts and compare links | SuperAI composer, social_links, planSocial | super_ai_quote prompt and pageUrl, model and social scope checks in super-ai | Protocol forwarding, invalid URL and access denial fixtures, app social tests |
| Compare linked organic posts | super_ai_benchmarks | Project context and benchmark prompt through the same quote, mapping and sample limitations in super-ai | App worker tests for ambiguous clients, time windows, medians and missing data |
| Follow up or refresh evidence | super-ai thread handler and worker checkpoints | Existing send, request, cancel and thread operations, source metadata and refresh instructions in super-ai | Worker fixtures, packaged guide and discovery checks |

The Agent API forwards these operations through the existing scoped Super AI actions. The connector retains 177 tools. No new migration or Agent API deployment is required. Fixture checks do not establish live provider access for an individual workspace.
