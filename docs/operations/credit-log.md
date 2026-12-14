# Netlify credit log

One row per day and after every task or production deploy. Numbers come from Netlify → Usage & billing.

| Date (WAT) | After | Total used | Deploys | Compute | Database | AI | Bandwidth | Notes |
|---|---|---|---|---|---|---|---|---|
| 2026-12-08 | Task 1 (docs) | not yet recorded | 0 | | | | | Netlify project not created yet |
| 2026-12-10 | CP1 attempt | 0 | 0 (2 failed deploys, free) | | | | | Blocked: team `tope-olajide` is on the legacy Free plan (`free-is-free`); `createSiteDatabase` returned 403 "database feature not available for this account"; `ai_gateway_available_on_plan: false`. Usage period Dec 1 to Jan 1. |
| 2026-12-11 | CP1 complete (2 production deploys) | 15.2 used / 300 (cycle Dec 11 to Jan 11) | 2 production (1 served 404) | | | | | Credit-based Free since Dec 10. Second CP1 deploy fixed the Next.js runtime; one more production deploy was used than planned. |
| 2026-12-12 | Task 5 (deploy previews only) | awaiting the owner's reading | 0 production; 3 deploy previews of `dev` | | | | | Preview E2E: 18 tests across teams and auth specs (16 passed + 1 local-only skip in the combined run; 8 + 1 in the teams-only run). Preview instance claimed by test owner `owner_preview` (credentials only in `.env.local`) with raised sign-up limits for testing. |
| 2026-12-12 | Task 7 (deploy previews only) | awaiting the owner's reading | 0 production; 3 deploy previews | | | | | Brief E2E is one 30-second journey on the preview; rules covered by 17 unit tests. |
| 2026-12-12 | After Task 7 (owner reading) | 50.7 / 300 | 2 production (30 credits) | 17.2 | (in compute) | < 1 | 2.4 | Web requests 5,207 (1 credit). Compute grows with preview builds and E2E runs; keep previews and E2E lean. |
| 2026-12-12 | Task 8 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 2 AI brief calls on the preview (about 1 credit each at most) | | One 40-second E2E journey covers AI generation, evidence, unchanged-skip, 60-second mode. |
| 2026-12-12 | Task 9 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | about 2 AI calls (brief, highlights not run) | | One 80-second two-person E2E journey; one retry needed for a local network drop. |
| 2026-12-12 | Task 10 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 AI calls in E2E | | One 60-second two-person E2E journey (3 runs while fixing selectors). |
| 2026-12-12 | Task 11 build (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Webhook path verified to answer without database calls when unconfigured. Live GitHub verification pending the owner. |
| 2026-12-12 | Task 12 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Agent E2E passed (slow environment: 54 s just to register). Build-agent token pending the owner. |
| 2026-12-12 | Task 13 (deploy previews only) | not re-read | 0 production; 2 deploy previews | | | 0 | | One 60-second two-person E2E; axe caught an aria-pressed on a link (fixed). |
| 2026-12-12 | Task 14 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 1 test brief AI call | | Scheduler uses delayed events (no polling); routine E2E 46 s; live scheduled-fire check run once. |
| 2026-12-12 | Task 15 (deploy previews only) | not re-read | 0 production; 3 deploy previews (1 failed build: web-push import) | | | 0 | | Push E2E 20 s. |
| 2026-12-13 | Task 16 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Owner decision: CP2 folded into the final merge. Channels E2E on the preview; live Resend/Slack/Teams delivery checked after the final merge. |
| 2026-12-13 | Task 17 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Goals E2E 35 s (one rerun after scoping selectors to visible elements: Next keeps previous routes mounted hidden). Brief and Activity E2E re-run green. |
| 2026-12-13 | Task 18 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | about 3 AI calls in E2E (draft, suggestions, story) | | AI features fall back to rules when AI is unavailable, so E2E passes either way. |
| 2026-12-13 | Task 19 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | about 1 AI call in E2E (summary) | | Library E2E plus Brief E2E 66 s, first try. |
| 2026-12-13 | Task 20 (deploy previews only) | not re-read | 0 production; 2 deploy previews | | | 0 | | Capture E2E (save page, import, token auth, revoke) plus Library E2E 46 s. |
| 2026-12-13 | Task 21 (deploy previews only) | not re-read | 0 production; 2 deploy previews | | | 0 | | Memory E2E plus Activity E2E 1.7 min; first run found activity titles weren't links (fixed). |
| 2026-12-13 | Task 22 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode: unit tests only now; Ask E2E written, runs in the combined batch. |
| 2026-12-13 | Task 23 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; Standing Questions E2E written. |
| 2026-12-13 | Task 24 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; Team knowledge E2E written. |
| 2026-12-13 | Task 25 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; Recaps E2E written. One new migration (recaps). |
| 2026-12-13 | Task 26 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; recaps E2E extended (story, PDF, share, revoke, compare, axe). Share pages read Blobs only. |
| 2026-12-13 | Task 27 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode (combined E2E now after Task 31); Insights E2E written. Probing the preview found the share page hanging on missing Blobs keys; fixed. |
| 2026-12-13 | Task 28 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; Collaboration E2E written (two people, private vs shared record). Task 27 preview build confirmed live. |
| 2026-12-13 | Task 29 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; Slack/Linear endpoint E2E written; live Slack and Linear round trips added to deferred production checks. No migration. |
| 2026-12-13 | Task 30 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; connectors E2E written. Generic connector engine (one Async Workloads function, one webhook route, one callback route). No migration. |
| 2026-12-13 | Task 31 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Batched-test mode; ten more providers on the connector engine; one migration (leave sources). Combined E2E run next. |
| 2026-12-13 | Combined E2E (Tasks 22-31) | not re-read | 0 production | | | a few AI calls (recaps, ask) | | 8 never-run specs, desktop, 6 workers: first run 5 failed in 2.2 min (4 test mistakes, 1 real WCAG 2.2 target-size bug in story mode, fixed); all 8 pass. About 10 min of preview database time. |
| 2026-12-13 | Task 32 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | API E2E run once on the preview. One migration (webhooks, deliveries, custom sources). |
| 2026-12-13 | Task 33 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | MCP E2E run once on the preview. No migration. New dependency @modelcontextprotocol/sdk. |
| 2026-12-13 | Task 34 (deploy previews only) | not re-read | 0 production; 1 deploy preview | | | 0 | | Governance E2E run once (two-factor sign-in, export, deletion). One migration (two_factor, workspace retention). |
