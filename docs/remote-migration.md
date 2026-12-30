# Remote MCP migration

Current release: MCP 0.10.0 / skill 1.8.1 at `https://mcp.socialsuite.app/mcp`, adding device authorization and Write defaults. December 8 deployment verification and the December 6 real-account browser/SDK pilot are recorded below. The original Vercel address retains its own issuer. Existing user configurations and key permissions remain unchanged; client-specific and paid/write workflow pilots are still required before migrating those users. Local installations remain supported.

## Cloud and headless sign-in

The browser and agent can run on different machines. A callback such as `127.0.0.1:27890` points to the browser's own machine; it cannot reach a listener on a cloud Hermes host. Copying the failed callback URL into chat was a manual workaround. Use device authorization for this situation.

1. Add `https://mcp.socialsuite.app/mcp` as a Streamable HTTP server using a device-capable client. The authorization metadata advertises `/device_authorization` and `urn:ietf:params:oauth:grant-type:device_code`. Device-only dynamic registration permits omitted/empty redirect URIs.
2. For current Hermes, merge [the device example](../examples/hermes-remote-device.example.yaml) into the active gateway profile, set `oauth.flow: device`, and run `hermes mcp login socialsuite --flow device` on that same host/profile. Substitute the configured server name. Initial device login runs in that terminal context, rather than a dashboard/background reconnect. See [Hermes's device login reference](https://hermesagent.com/docs/reference/mcp-config-reference#device-code-login-rfc-8628).
3. The agent prints `verification_uri_complete` and the matching public `user_code`, then keeps polling. Open that link, check the code, and enter your existing Agent API key once. The SocialSuite success page stays hosted; the agent receives tokens automatically. Never paste an API key, OAuth token, device secret or callback URL into chat.
4. Tokens go into the client's credential store; existing refresh/revocation apply. Verify identity, catalog and overview before switching a working connection. Do not remove existing credentials until the new connection passes discovery.

Desktop clients with a reachable registered callback retain S256 PKCE browser OAuth. Other clients choose their own authentication implementation; device authorization support must exist in the client. If neither device login nor a reachable callback is available, use supported secure bearer settings or report the unsupported step. Merely changing the MCP URL does not change a client's selected login flow.

New keys created through the app or MCP key-creation tool default to Write. Explicit Read remains available; existing keys are never upgraded. Backend workspace, credit and workflow approval checks remain enforced. The app sends the selected permission explicitly; the Agent API's legacy fallback for raw requests omitting permission is unchanged.

Device state, approval nonces and poll tickets use the existing encrypted shared store, with issuer/client/resource binding, ten-minute expiry, strict Origin/cookie checks, a human-verifiable code, five-second polling with `slow_down`, and atomic single-use redemption. The browser never sees the device secret or tokens. No database migration, credential rotation, DNS change or invalidation of existing OAuth grants is needed. New device records are additive; rolling back removes new device logins but existing issued access/refresh records remain compatible.

### Device verification

`npm test` covers cross-instance approval/polling, wrong clients/resources/scopes, CSRF, invalid keys, cancellation, expiry, backoff, concurrent approvals/redemption, refresh, replay and revocation. `npm run test:browser` runs a real Chromium browser through both PKCE and hosted device approval, with the cloud polling agent using a separate store/provider instance and no callback listener during the device flow.

After deployment run `npm run smoke:remote` and `npm run verify:live-device` from `mcp/socialsuite`, against both public endpoint URLs. The latter verifies discovery, pending, hosted cancellation, denial and replay with no account access. If an explicitly authorized account key is supplied through `SOCIALSUITE_API_KEY`, it also verifies approval, discovery of at least 177 tools and required workflow names, identity, refresh and OAuth grant revocation; it does not revoke that underlying key, edit content or run paid tools. Account-key verification and every commercial client remain distinct from the no-account live cancellation probe.

### Verified device rollout — December 8, 2026

[MCP PR #40](https://github.com/bkarthik2299/socialsuite-agent-tools/pull/40) merged as `7b150aa995bef7c175303cc063f400793df6de83`. Vercel production deployment `dpl_CyX1oC7iQWicrGZ28Z3rgqqJibTa` completed. Both public `/healthz` responses report connector 0.10.0 and skill 1.8.1. Both public smoke checks passed readiness, issuer-local OAuth discovery, device grant advertisement and missing/invalid credential rejection. Both live device probes passed pending, hosted cancellation without a redirect, denial and replay rejection using the existing production shared store. These probes granted no account access.

All 16 protocol checks passed, including a TTL-enforcing shared-store fixture; the real Chromium check passed both registered-callback PKCE and callback-free device approval with automatic token polling on a separate provider/store instance. The Node 22/24 × Windows/Ubuntu matrix and browser CI job all passed. The 155-tool contract matched current app main, the dependency audit reported zero vulnerabilities, and both updated skills validated. The production runtime-log page showed no console entries for this deployment after the probes; this is a console-log observation, not an account-workflow test.

The companion [app PR #179](https://github.com/bkarthik2299/social-suite-app/pull/179) contains Write-default onboarding, secret-free cloud-aware setup prompts and the application documentation updates. Local verification passed 655 app unit tests across the initial run and an environment-corrected rerun of three suites, all seven MCP viewport checks, production build/prerender and SEO checks. No real-account device approval, paid actions or individual commercial-client connection was claimed from the no-account probes.

Hermes's current native device CLI prints the verification URI and public code. An agent can present SocialSuite's prefilled link as `https://mcp.socialsuite.app/device?user_code=DISPLAYED-CODE` using that public code, avoiding manual code entry. The page still displays the code for comparison. After the user submits their key, polling completes sign-in automatically. Never put the private `device_code`, API key or OAuth token in this link.

## Feature baseline

This change starts from MCP 0.8.0 / portable skill 1.7.0 at `93ec7ca`, rather than any older local checkout. The latest contract check also passes against application main `35e1a8258be90b6cf576f405035fdf2292328bb7` (app PR #177). The remote release is MCP 0.9.6 / skill 1.8.0. Re-fetch both branches and rerun the contract check before release if either advances.

The contract check now verifies discovery for all 92 direct Agent API dispatch routes, Image Studio routes, Analytics AI, and all delegated Super AI / Analytics / Reports actions. It checks connected Reports, arbitrary catalog metrics, keyword comparisons, SEO snapshot dates, layout, formulas, attachment limits and permission annotations. The existing workflow tests also cover collaborative note links, Analytics AI receipts, deadlines, local signed uploads and report revision conflicts.

Personal note pins, notification inbox management, the detailed credit Activity log and Vault folder management have app UI implementations but no dedicated Agent API routes at this baseline. The guide now states those boundaries. This transport migration does not add database shortcuts to emulate them or change the production application's permissions.

## Architecture

`createSocialSuiteServer()` owns all tool registration. `api-key-index.ts` remains the local stdio entrypoint at the same path. `remote.ts` provides stateless Streamable HTTP using that same registration. There is no process-wide remote user or default credential: an AsyncLocalStorage context carries each authenticated API key to the existing Agent API.

Every HTTP MCP request validates the underlying API key against `whoami`. Tool execution still goes through the existing backend read/write, membership, workspace and credit checks. OAuth tokens represent grants to those API keys; they are not upstream Supabase tokens. Never configure a shared user API key on the hosted MCP.

The server supports the existing SDK v1 protocol family through 2025-11-25. This change deliberately does not combine the transport migration with a breaking SDK v2 migration. Test actual client protocol compatibility; newer-only clients may need a later compatibility release.

## Skills and updates

Keep full workflow sources in `skills/hermes/socialsuite/` for compatibility with existing installation paths. They are portable content despite the historical folder name. `mcp/socialsuite/scripts/build-guides.mjs` packages those files into the server at build time, so a reviewed release contains matching code and guides without runtime GitHub fetches.

`socialsuite_get_workflow_guide` exposes overview, workflows, reports, analytics, super-ai and image-studio topics, their versions and content hashes. Read-only MCP resources expose the same guides. The initialization instructions and `whoami` tool description tell agents to retrieve the relevant guide; resources alone are not assumed to load automatically.

`skills/socialsuite/SKILL.md` is a small optional entrypoint usable by any skill-capable client. It has no copied workflow references and instructs the agent to fetch current guidance. Retain the complete offline skill for older local servers. An already loaded guide does not refresh itself in an active conversation; fetch for each new workflow, and refresh tool discovery after releases that add or change schemas.

## Authentication

Remote clients can send an Agent API key in the Authorization Bearer header. OAuth discovery, dynamic registration, S256 PKCE, authorization-code exchange, rotating refresh tokens and revocation are also implemented using the MCP SDK's auth router. Users explicitly connect a SocialSuite Agent API key through the consent form. The consent form displays which client is connecting and explains the key's permissions. It does not request SocialSuite passwords.

Access tokens last one hour; grants last 30 days. Revoking a grant invalidates its access and refresh tokens. Revoking the underlying API key or removing membership also blocks subsequent requests because the backend is checked each time. OAuth stored data is encrypted with a stable deployment secret. Preserve that secret and durable storage across releases; changing it requires reconnection.

`AuthStore` is only a local-development persistent-file implementation. It is not suitable for Vercel functions. Hosted deployment uses `SupabaseCredentialStore` and the isolated `mcp_private` schema in the existing SocialSuite Supabase project. `DELETE RETURNING` atomically consumes single-use records, a database counter rate-limits requests across Vercel instances, and a bounded cron job removes expired records. Production and preview use separate namespaces, storage credentials and encryption secrets. Stored ciphertext is bound to its namespace and record ID using AES-GCM authenticated data.

## Supabase deployment configuration

The database migration is `supabase/migrations/20261205133001_remote_mcp_oauth_storage.sql`; its version matches the installed migration history. This repository owns these MCP infrastructure objects. Existing application migrations and tables are untouched.

`mcp_private.environments` contains only namespace credential hashes; records contain encrypted values and hashed identifiers. RLS is enabled with no public table policies, and table grants are revoked from browser roles. A narrow public invoker RPC delegates to a private definer function that verifies the namespace storage credential on every operation. That definer is needed solely for access to these isolated infrastructure tables; the hosted MCP never receives a Supabase service-role key. The publishable key alone cannot access MCP records. Never expose `mcp_private` through the Data API schema configuration.

Configure these server-only environment variables on the separate `socialsuite-mcp` Vercel project, with distinct values for preview and production:

- `SOCIALSUITE_MCP_PUBLIC_URL`: stable canonical HTTPS origin for production. Branch previews derive their origin from Vercel's trusted `VERCEL_BRANCH_URL` system variable so new branches require no manual OAuth URL changes.
- `SOCIALSUITE_MCP_ADDITIONAL_PUBLIC_URLS`: optional comma-separated production origins, explicitly allowlisted for domain migration. Each origin serves its own OAuth issuer and resource metadata using the same durable store. Keep the original public URL configured so existing clients retain their refresh flow. Preview deployments ignore production aliases.
- `SOCIALSUITE_MCP_STORAGE_URL`: the existing Supabase API origin.
- `SOCIALSUITE_MCP_STORAGE_PUBLISHABLE_KEY`: the public Supabase gateway key.
- `SOCIALSUITE_MCP_STORAGE_NAMESPACE`: the environment's provisioned MCP namespace.
- `SOCIALSUITE_MCP_STORAGE_KEY`: a dedicated 32-byte random hex credential whose hash is registered in the matching namespace.
- `SOCIALSUITE_AUTH_ENCRYPTION_KEY`: a separate stable 32-byte random hex key.
- `SOCIALSUITE_MCP_ALLOWED_ORIGINS`: optional exact browser origins. Server-to-server clients can omit Origin.

Keep secrets out of GitHub and client configurations. `api/index.js` exports the stateless Express application through Vercel's Node runtime. `/healthz` reports release versions; `/readyz` additionally verifies the Supabase storage connection. Both fail closed through the shared limiter when storage is unavailable. Keep Vercel near Supabase (`sin1` for the existing Singapore project).

`supabase/tests/remote_mcp_storage.sql` verifies grants, the credential gate, rate limits, single-use consumption and environment isolation in a rolled-back transaction. `mcp/socialsuite/scripts/smoke-storage.mjs` verifies the actual REST boundary with disposable MCP-only fixtures, including concurrent redemption from independent store instances. Neither accesses app data. Live checks are explicit; CI uses offline tests and never receives production storage credentials.

## File handling and Vercel limits

The three existing convenience upload tools retain `filePath` for local stdio and additionally accept `fileName` plus `dataBase64`. Remote file paths are always rejected before filesystem access. Studio and task clients can also prepare signed uploads and PUT bytes directly into existing private storage. Report logos are limited to 2 MB.

Vercel has a 4.5 MB function request/response limit. Base64 expands files, so do not send a 10 MB file in one MCP request to Vercel. Use direct signed upload for Studio and tasks. Large prepared Super AI attachment payloads and unusually large tool results require a verified size-safe remote path before those workflows can be migrated. Keep those users on the supported local connector until that path passes end-to-end tests; do not silently drop attachments, downsample files or truncate report data.

## Client setup and verification matrix

Use `https://mcp.socialsuite.app/mcp`, the verified production HTTPS endpoint. The Agent API URL is the upstream application API and cannot be used as an MCP connection URL. Treat other deployments as candidates until their own checks pass.

| Client | Setup path | Required pilot |
| --- | --- | --- |
| Claude web/Desktop | Custom remote connector; choose OAuth or supported API-key auth | Discovery, OAuth refresh, a read and an authorized edit |
| Claude Code | HTTP MCP entry, then authenticate using the client's MCP flow | Reload, preserved server name, upload and rollback |
| Codex | HTTP MCP URL with OAuth, or `bearer_token_env_var` for an Agent API key | Discovery, read/write scope, optional skill loading |
| Hermes | Remote HTTP MCP entry; OAuth or bearer key | Reload, prefixes, parallel calls and signed uploads |
| Perplexity Computer | Custom remote connector using its supported auth mode | Discovery, guide retrieval and a representative workflow |
| OpenAI API agents | Remote MCP integration with explicit authorization header and tool approvals | Approved tool selection, failures and reconnection |
| Other MCP clients | Supported Streamable HTTP transport and auth | Test rather than assume resources, skills or file access |

Official client references checked for this change:

- [Claude connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- [Codex configuration](https://learn.chatgpt.com/docs/config-file/config-reference)
- [Hermes MCP](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp)
- [Perplexity remote connectors announcement](https://www.perplexity.ai/changelog/what-we-shipped---march-13-2026)
- [MCP TypeScript SDK v1](https://ts.sdk.modelcontextprotocol.io/)

These are setup targets, not claims that every commercial client has been tested. Subscription, admin and connector policies vary.

## Controlled migration

1. Provision a separate Vercel project from this repository at the repository root (the checked-in `vercel.json` builds the nested connector and rewrites requests to `api/index.js`). Leave `social-suite-app` and its domains unchanged.
2. Apply the checked-in Supabase migration (already installed on the current SocialSuite project) and provision separate preview/production credentials. Set an explicit public HTTPS origin, allowed browser origins and encrypted auth-store secret. Never infer the OAuth issuer from a caller-controlled Host header.
3. Deploy the candidate to a stable pilot hostname. Keep deployment protection on internal previews; use the explicit bypass mechanism for automated testing. Public MCP access uses its own application authentication at the final hostname.
4. Verify unauthenticated 401/discovery, invalid keys, revocation, workspace isolation, read/write gates, guide versions, signed uploads, interrupted paid workflows and maximum supported payload sizes.
5. Run the client pilot matrix. Do not change active user configurations or run paid workflows without their authorization.
6. Migrate small cohorts during a new session, retaining each old configuration and local files. Do not register local and remote servers under duplicate names simultaneously.
7. Keep backend/tool compatibility for existing local clients. Monitor errors and latency; roll back the hosted release if the pilot regresses.
8. Announce an eventual local retirement only after every required workflow has a verified remote equivalent. There is no automatic removal or cutoff in this change.

For Claude Code project `.mcp.json` files, the opt-in migration helper defaults to read-only verification. It requires an existing named server, validates the remote identity/guide tools, backs up the exact original config, preserves unrelated entries, writes no API key, and only replaces the entry with `--apply`:

```sh
node mcp/socialsuite/scripts/migrate-claude-code.mjs --config /absolute/path/to/.mcp.json --url https://mcp.socialsuite.app/mcp
node mcp/socialsuite/scripts/migrate-claude-code.mjs --config /absolute/path/to/.mcp.json --url https://mcp.socialsuite.app/mcp --apply
```

Run these commands from the repository root and set `SOCIALSUITE_API_KEY` for the verification calls. Complete OAuth in Claude Code after applying; the migration cannot silently authorize a new client. Restore the printed backup to roll back. This helper is intentionally specific to Claude Code's project config; it does not rewrite Codex TOML, Hermes YAML or arbitrary client files.

## Release and rollback

Use GitHub as the source of truth. Require CI on both code and skill changes. Deploy a candidate build, verify it, then promote that same tested build. A skill-only update still builds a release so its guide versions/hashes match the deployed content. Keep previous artifacts available for rollback and leave the durable OAuth schema backward compatible.

Before release, from `mcp/socialsuite`:

```sh
npm ci
npm test
npm run check:contract -- /absolute/path/to/current-app-main
npm audit --omit=dev --audit-level=moderate
```

Existing `npm start`, entrypoint paths, `.env` configuration and backend contracts remain supported. Rollback of the remote service does not require users to reinstall their skills or rotate their API keys.

## Routine feature and guide releases

1. Pull current `main` and create a feature branch in this repository.
2. Update MCP tool code and the matching skill references. For app features, run the contract check against the matching current application checkout; deploy additive backend support first when required.
3. Increment the connector version in `mcp/socialsuite/package.json` and its lockfile, and the full workflow skill metadata version when its packaged guidance changes. The build reads those versions automatically. Update this repository's README/release status and any affected app-side setup, feature notes or `public/llms.txt`; retain clearly labelled historical verification records. README-only or optional bootstrap-skill wording changes do not change the packaged workflow-guide version.
4. Open a PR. GitHub tests Node 22/24 on Windows and Ubuntu; Vercel builds a protected preview and independently runs the tests plus the dependency audit before accepting a deployment.
5. Verify the preview, then merge the reviewed PR to `main`. Vercel’s existing Git integration deploys production automatically. A failed build keeps the previous production release serving requests.
6. Verify `/readyz`, release versions, authentication and the changed workflow. Existing users keep the same endpoint and credentials; clients may need to reload discovery when tool schemas change. Guides are fetched from the matching deployed release.

Code and guidance ship together; no separate skill-copy release is needed for remote clients. Do not rotate infrastructure secrets during routine updates. Keep database changes additive and backward compatible so a Vercel rollback can restore the preceding server release without disconnecting users.

## Production verification

### Custom domain rollout

The public endpoint is `https://mcp.socialsuite.app/mcp`. Vercel project assignment, DNS and HTTPS verification are complete. GoDaddy is the authoritative DNS provider; its project-provided CNAME uses name `mcp`, target `13fedd3c612e5b04.vercel-dns-017.com`. The app's existing records and nameservers remain unchanged.

The current production configuration keeps `SOCIALSUITE_MCP_PUBLIC_URL=https://socialsuite-mcp.vercel.app` and the production-only `SOCIALSUITE_MCP_ADDITIONAL_PUBLIC_URLS=https://mcp.socialsuite.app`. Each address advertises its own issuer; new users use the custom address. Verify DNS, HTTPS, readiness, discovery and the authentication challenge at both addresses after releases. Keep both configured for existing clients; do not redirect MCP requests or rotate storage/encryption credentials for this domain rollout. Unknown hosts remain denied.

Both addresses pass these public checks on December 6, 2026. Recommend the custom address for new connections and retain the original address for existing users. Examples and the default smoke target use the custom address. The separately authorized real-account pilot also passed; these checks do not replace the commercial-client pilot matrix.

Run `npm run smoke:remote` from `mcp/socialsuite` after deployment. Without a credential it checks readiness, OAuth discovery and the authentication challenge. With `SOCIALSUITE_API_KEY` or `SOCIALSUITE_MCP_ACCESS_TOKEN`, it also connects through the MCP SDK, discovers tools, reads identity and fetches the current guide. It never edits app data or spends credits, and it reports clearly when account checks were not run.

The same SQL migration is recorded in the application repository to keep its production migration history aligned. The isolated MCP schema is not reapplied during ordinary Vercel builds.

## Browser and live-account verification

`npm run test:browser` runs a real Chromium consent form against disposable local fixtures. Run `npx playwright install chromium` first. CI runs this test independently of the Node 22/24 protocol matrix. It caught an actual browser-only failure in 0.9.2: `Referrer-Policy: no-referrer` caused form navigation POSTs to send `Origin: null`, which the strict CSRF check correctly rejected. Version 0.9.3 uses `same-origin` on the consent page; null, missing and foreign origins remain rejected. Revoked underlying keys return OAuth `invalid_grant` on refresh, while a temporary backend failure remains `server_error` without consuming the refresh token.

For an explicitly authorized live pilot, create a temporary **Read** key in the account UI, then run `npm run verify:live-oauth` from `mcp/socialsuite`. Open the printed authorization URL and enter that key only on the SocialSuite consent page. The SDK handles discovery, registration and S256 PKCE. The pilot keeps tokens in process memory, checks tool discovery, identity, catalog, one bounded workspace read, all six guide/resource topics, refresh rotation, replay denial and reconnection. It prints check results without account content or credentials.

When the pilot prints `awaiting_api_key_revocation`, revoke only that temporary key in the account UI. The pilot verifies access and refresh rejection, revokes its OAuth grant, and exits. Always revoke the key even if the test fails or times out. These reads do not spend credits or edit workspace content. Paid actions, real write workflows and client-specific setup still require their own authorized pilots; the SDK pilot does not establish that every commercial client has been connected.

The browser regression uses a separate callback origin, matching a real AI client. Version 0.9.4 also allows that registered callback origin in the consent page's `form-action` CSP: Chromium checks the final 303 destination, so `'self'` alone prevents the OAuth return navigation. Scripts, frames and arbitrary form destinations remain blocked; the callback URL still has to match the client's registered redirect URI.

Version 0.9.5 normalizes the older Agent API's exact invalid/revoked-key HTTP 400 messages to authentication failures during `whoami` validation. This preserves a 401 MCP challenge and OAuth `invalid_grant` without changing the backend or treating unrelated bad requests/outages as credential failures. Public smoke checks also probe an invalid bearer key, in addition to missing credentials.

## Verified production rollout — December 6, 2026

The production account pilot passed on MCP 0.9.5 from main `90bd14b3e36d49dd25b2a50c186cda29ef17bede` ([auth compatibility PR #36](https://github.com/bkarthik2299/socialsuite-agent-tools/pull/36)); the app onboarding is from `35e1a8258be90b6cf576f405035fdf2292328bb7` ([app PR #177](https://github.com/bkarthik2299/social-suite-app/pull/177)). Version 0.9.6 preserves that authorization flow and corrects the SDK's secondary limiter identity as described below.

| Boundary | Result |
| --- | --- |
| Public transport and discovery | Valid HTTPS, readiness, issuer/resource URLs and 401 challenges pass on custom and original Vercel hosts. |
| OAuth browser → client | Actual production consent and a separate loopback callback complete through SDK discovery, registration and S256 PKCE. |
| MCP → real workspace | Read-only identity/catalog and a bounded workspace overview succeed; 155 tools are discovered. No account content is included in the test output. |
| Central guidance | All six guide topics and six resources are discovered and retrieved. |
| Durable authorization | Refresh rotates, replay is denied, and a fresh client reconnects using the stored authorization. |
| Revocation | Revoking the test key in the account UI makes the existing OAuth access token return 401; refresh returns 400. OAuth grant revocation returns 200. Both temporary keys are revoked. |
| Supabase storage | Rolled-back live SQL tests pass for the secret gate, atomic single-use records, rate limits and environment isolation. All three private tables have RLS and no anon/authenticated SELECT grants; both namespaces and expiry cleanup are active. |
| Local/protocol compatibility | All 11 connector tests pass on Node 22/24, Windows/Ubuntu. The real Chromium cross-origin consent test passes in CI. Contract checking matches the current app, including 92 direct routes and delegated workflows. Production dependency audit is clean. |
| App onboarding | Live page displays the custom URL, defaults new keys to Read, excludes credentials from copied chat instructions, and preserves the local fallback. Focused onboarding tests and all seven MCP viewport checks pass. Production build and prerender pass; the live page has no captured browser errors. |

The app's [regression run](https://github.com/bkarthik2299/social-suite-app/actions/runs/47609652311) passes all 654 unit tests, backend/database checks, build, SEO and browser shards 1–3. Shard 4 repeats two unrelated baseline failures (Notes selection and the sidebar usage badge height), also present on main before this change ([baseline run](https://github.com/bkarthik2299/social-suite-app/actions/runs/47528295957)). No checks were disabled and no unrelated app components were changed.

Rollout scope: remote setup is now the default for new connections. Existing local configurations are retained rather than silently rewritten. The SDK pilot is not a claim that Claude, Codex, Hermes, Perplexity Computer and every other commercial client have each been configured; complete that client's OAuth/settings step and confirm discovery. Paid actions, real workspace edits and large prepared Super AI attachments were deliberately outside this Read-key pilot.

The production log review found SDK `express-rate-limit` forwarding-header warnings on OAuth endpoints. Version 0.9.6 supplies the SDK's authorization, registration, token and revocation limiters with the same keyed, privacy-preserving client identifier as the distributed limiter. Vercel's trusted client header takes precedence; outside Vercel, forwarding headers are ignored. IPv6 subnets share a bucket. The SDK's endpoint-specific limits and the shared database limit both remain enabled, and Express `trust proxy` remains false. Tests verify all four endpoints receive the injected key and that different platform client addresses are separated without accepting a spoofed alternate header.

After 0.9.6 deployed from `e6384d2fec139fe49857c174aee0aaa62f3579c0`, public smoke checks passed on both addresses. Probes of `/register`, `/authorize`, `/token` and `/revoke` returned the expected 201/200/400/200 statuses without granting account access. The new deployment's Vercel runtime-log view showed no matching warnings after those probes. The app repository's [remote MCP guide](https://github.com/bkarthik2299/social-suite-app/blob/main/docs/remote-mcp.md) records the frontend/backend release responsibilities; this document owns the detailed hosted MCP runbook.
