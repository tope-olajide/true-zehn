# TrueZehn: Implementation Plan

Approved Dec 8, 2026. Delivery order follows 12 slices and 35 tasks. Each task is a vertical slice through database,
server, UI, tests, docs, and demo. A task is done only when the Definition of Done in
[quality-requirements.md](./quality-requirements.md) passes. A slice starts only when the previous slice's gate passes.

## Rules

- Work on branch `dev` (free branch deploy). Merge to `main` (production, 15 credits per deploy) only with the product
  owner's approval. CP1 is done. **Owner decision (Dec 13): CP2 is folded into the final merge.** All remaining work
  is finished and tested on the `dev` deploy preview, then merged to production once, after Task 34b. The
  production-only checks below run right after that deploy, inside Task 35.
- **Deferred production checks** (scheduled functions and the GitHub App only work on production): claim `/setup`
  with `INSTANCE_SETUP_TOKEN`; create the GitHub App from production and connect `tope-olajide/true-zehn`; a routine
  set for the next 15-minute slot shows "Sent" in Delivery history; delayed Async Workloads event fires;
  `maintenance.daily` runs; a real-browser push arrives; Teams, Slack and email test messages arrive; `/truezehn checkin`,
  `update` and `ask` round trips from Slack (app recreated from the new manifest, Signing Secret saved); Linear OAuth app
  registered, an organization connected, backfill imports and a completed issue arrives by webhook; Atlassian, Asana and
  Notion apps registered, each connected once (Jira webhook registered, Asana project handshakes, Notion verification
  token pasted back), and a recap exported to Notion; Task 31 apps (GitLab, Bitbucket, Microsoft, Google, Zoom, Trello
  key) registered and one each connected, with a Google or Outlook out-of-office event showing as time off.
- **Time trigger:** no later than Dec 14, 2026 12:00 PT (20:00 WAT), stop and run Task 35. The final production deploy
  lands before Dec 14 11:59 pm PT. No merges to `main` from then until Dec 18. Live and free through Dec 31.
- **Testing approach (owner decision, Dec 13, for speed):** from Task 22, each task runs type checks, lint on changed
  files and that module's unit tests, and adds its E2E journey without running it. Every push's preview build is
  checked at the start of the next task. One combined E2E run (parallel, against the preview) happens after Task 31
  (owner decision, Dec 13; moved from Task 27) and a full run before Task 35.
- After each task: update this file's status and matrix, log credit usage in
  [credit-log.md](./operations/credit-log.md), and (from Task 12) post the build agent's check-in.
- Feature names follow [product-spec §3](./product-spec.md#3-feature-names).

## Status

| Slice | Task | Title | Status |
|---|---|---|---|
| 0 Platform | 1 | Revised documentation set | Done |
| | 2 | Scaffold, agent skills, platform verification (CP1) | Done (delayed-event check moved to CP2) |
| 1 Foundation | 3 | Design system and landing page | Done |
| | 4 | Accounts, sessions, owner setup, app shell | Done |
| | 5 | Onboarding, teams, members, roles, profiles | Done |
| | 6 | Demo template, judge accounts, sample workspaces | Skipped (owner decision, Dec 12) |
| 2 Morning Brief and Check-ins | 7 | Activity records, manual capture, Morning Brief (deterministic) | Done |
| | 8 | AI service, Morning Brief generation, usage controls | Done |
| | 9 | Check-ins | Done |
| 3 GitHub, Activity, People, Agents | 10 | Activity feed, projects, Teams & People | Done |
| | 11 | Integration framework, GitHub, live workspace | In progress (built and deployed to preview; waiting for the owner to create the GitHub App and connect the repo) |
| | 12 | Agent teammates (part 1) | Done |
| 4 Notifications | 13 | Notification centre and preferences | Done |
| | 14 | Scheduling engine and morning routine | Done |
| | 15 | Browser push | Done (real-device delivery checked at CP2) |
| | 16 | Teams, Slack (outbound), email channels | Done (live delivery checked after the final merge) |
| 5 Goal Journals | 17 | Goals, OKRs, updates | Done (template OKRs dropped with Task 6) |
| | 18 | Goal Journals AI | Done |
| 6 Library and Memory | 19 | Learning Library | Done |
| | 20 | Capture from anywhere | Done (extension ships as a download; store listings need the owner's Firefox/Edge developer accounts) |
| | 21 | Memory | Done (template records dropped with Task 6) |
| 7 Ask Zehn | 22 | Search and Ask Zehn | Done (E2E batched) |
| | 23 | Standing Questions | Done (E2E batched) |
| | 24 | Team knowledge | Done (E2E batched) |
| 8 Recaps | 25 | Recap engine and contribution record | Done (E2E batched) |
| | 26 | Recap stories, sharing, exports | Done (E2E batched) |
| 9 Insights | 27 | Insights | Done (E2E batched) |
| 10 Collaboration and integrations | 28 | Collaboration | Done (E2E batched) |
| | 29 | Slack inbound and Linear | Done (E2E batched; live round trips deferred) |
| | 30 | Jira, Confluence, Asana, Notion | Done (E2E batched; live round trips deferred) |
| | 31 | More connectors | Done (E2E batched; live round trips deferred). monday.com built (free plans include API access). Zendesk: Planned (no free plan, API needs a paid or trial account). Teamwork: Planned (not built before submission; free-plan API access not verified). |
| 11 API, agents, enterprise | 32 | Public API, keys, outbound webhooks, custom sources | Done |
| | 33 | MCP server, CLI, agent teammates (part 2) | Done |
| | 34 | Governance and enterprise administration | Done (export, deletion, retention, audit CSV, access review, session controls, two-factor, controls document). SSO, SCIM and a per-workspace AI switch: Planned. |
| Docs | 34b | README, landing pages (home, about, features, use cases), full user docs from docs/feature-log.md | Done (plus /pricing: Free now, Pro and Business coming soon) |
| Submission | 35 | Submission hardening and final production deploy (time-triggered) | Planned |

## Tasks and acceptance criteria

### Slice 0: Platform

**Task 1. Revised documentation set.** Write product spec, architecture, UI/UX spec, this plan, quality requirements,
credit budget and log, setup index.
Acceptance: every FR maps to a task (matrix below); every external service listed is free or marked conditional; the
original spec is unchanged.

**Task 2. Scaffold, agent skills, platform verification (CP1).**
User steps: confirm credit-based Free plan and note credits and reset date; create the Netlify project from the repo;
production visibility public; branch deploys for `dev`; install Async Workloads (team level) with scheduler interval
300 s; set `BETTER_AUTH_SECRET`, `INSTANCE_SETUP_TOKEN`, `TRUEZEHN_ENCRYPTION_KEY` (from `npm run secrets`, separate
encryption key per context where supported); `netlify login`, `netlify link`.
Agent steps: Netlify and shadcn skills; Next.js, Tailwind v4, shadcn, ESLint, Prettier, Vitest, Playwright, Drizzle
beta; `netlify.toml` with two code-based rate limits; MIT in package.json; CI.
Probes (token-protected): Database migration with `pg_trgm` and `tsvector` plus a transaction; Blobs strong and
eventual reads in a context-named store; Async Workloads immediate and 2-minute delayed events, and a preview event never
running in production; AI Gateway call to `claude-haiku-5-5`; rate-limit burst; `deploySucceeded`; `dev` branch database
isolation; per-context env values; the same probes under `netlify dev`; Better Auth placeholder email; adapter decision.
Acceptance: first production deploy (CP1) live on `*.netlify.app`; [platform-verification.md](./platform-verification.md)
records each result, measured credits, and decisions; fallbacks applied for any failed probe.

### Slice 1: Foundation, sign-in, onboarding

**Task 3. Design system and landing page.** Tokens (light, dark), fonts, theme toggle, themed shadcn components and
variants, shared pieces, static landing page.
Acceptance: landing is static (no database), first load under 300 KB, Lighthouse 95 or higher, axe clean in both themes.

**Task 4. Accounts, sessions, owner setup, app shell.** Better Auth username sign-in, `/setup`, account settings,
admin area (Platform Health, sign-up limits), registry-driven shell with jump menu, create-workspace dialog.
Acceptance: register, sign in, create a workspace, sign out (E2E); lockout and sign-up cap tested; public pages make no
database calls (DB-spy test); owner can claim the instance once.

**Task 5. Onboarding, teams, members, roles, profiles.** Multi-step onboarding, nested open/private teams, members
table, five roles, invite links, join flow, workspace switcher, admin reset links, profiles with avatars, audit entries,
authorization service.
Acceptance: role-by-action matrix passes; cross-workspace access denied; private teams hidden; invite expiry; a second
user joins by link (E2E).

**Task 6. Demo template, judge accounts, sample workspaces.** **Skipped** by the product owner (Dec 12): judges use
the app normally, with no demo template, seeded sample workspace, or sample content. Consequences for later tasks:
"template" seed items (Tasks 7, 9, 17, 21, 25) and "Generate demo AI content" (Task 8) are dropped; the judge account
is an ordinary account the owner registers before submission (Task 35), with credentials in the submission notes;
FR-091 is reduced to the judge account plus the read-only live workspace (Task 11).

### Slice 2: Morning Brief and Check-ins

**Task 7. Activity records, manual capture, Morning Brief (deterministic).** Projects, activities, record links,
source labels, idempotency keys, quick capture, layered brief without AI (Your attention, What moved, What's next,
Action items, Your focus, Team pulse), "Why am I seeing this?", EvidenceDrawer, template activities.
Acceptance: ranking rules tested; visibility tested; log work → What moved → evidence (E2E).

**Task 8. AI service, Morning Brief generation, usage controls.** AI pipeline, `generateMorningBrief`, persisted briefs
with evidence, AiLabel, Regenerate, history, For me / Team, skip AI when unchanged, New since yesterday, 60-second mode,
Listen, Since you were away, usage ledger, quotas, budget, fallback, Admin → Usage & limits, Generate demo AI content.
Acceptance: unknown evidence IDs rejected; private records never in packets; quota and budget enforced; fallback UI;
60-second mode keyboard and axe pass; a live brief regenerates with new work.

**Task 9. Check-ins.** Questions, custom team questions, plan follow-up, attached activity, Draft from my work,
dictation, visibility, not working today, snooze, history, Team highlights, blocker routing, What's next feed, team
schedules, holidays and leave, template check-ins.
Acceptance: private reflection and energy never visible to leads or team AI context; follow-up states persist; a
blocker reaches a teammate's brief (E2E).

### Slice 3: GitHub, Activity, Teams & People, Agents

**Task 10. Activity feed, projects, Teams & People.** Filters, views, saved views, paging, detail drawer, project pages,
org map, team and member profiles, jump menu to people, teams, projects.
Acceptance: filter queries and saved views tested; member pages exclude private records; private teams respected.

**Task 11. Integration framework, GitHub, live workspace.** Directory, owner Integration Setup, GitHub App manifest
flow, installation connect, 12-month backfill, verified buffered webhooks, Sync now, member mapping, disconnect, guide.
Acceptance: signatures verified; duplicate deliveries processed once; the webhook path makes no database calls; real
pull requests from `tope-olajide/true-zehn` appear in "TrueZehn build (live)".

**Task 12. Agent teammates (part 1).** Agent members, AgentBadge, management rules, personal access tokens, buffered
agent endpoints, agent work across surfaces, Release Bot persona, build agent check-in script.
Acceptance: token scopes enforced; agents cannot use web sign-in; permissions not inherited; the live workspace shows
human and agent check-ins side by side.

### Slice 4: Notifications

**Task 13. Notification centre and preferences.** Type registry, first domain events, permission-aware recipients,
dedupe, bell, popover, full page, preferences matrix, snooze.
Acceptance: preference resolution, quiet hours, focus mode, dedupe tested; a blocker notification opens the blocker (E2E).

**Task 14. Scheduling engine and morning routine.** Schedules and runs, 15-minute slots, versioned events, skip rules,
scheduled briefs, check-in reminders for non-submitters, not-viewed reminder, weekly planning, hooks for later
schedules, defaults, morning routine onboarding, delivery history, `maintenance.daily`, test brief.
Acceptance: DST cases (America/Los_Angeles Mar 8 and Nov 1, 2026; Europe/London), Africa/Lagos, stale versions,
idempotent runs, skip rules, reconciliation all tested.

**Task 15. Browser push.** VAPID keys in Admin, service worker, manifest, explain-then-ask permission, device
subscriptions, web-push adapter, 404/410 handling, deep links, test push.
Acceptance: payload, subscription lifecycle, and 410 handling tested; real blocker push received.

**Task 16. Teams, Slack (outbound), email channels (CP2).** Teams Workflows webhook channel and guide; Slack app,
OAuth, channel posts, DMs; SMTP email gated on configuration; channel cards.
Acceptance: message builders, URL validation, retries, Not configured gating tested on the preview. Live delivery
checks move to the deferred production checks (see Rules).

### Slice 5: Goal Journals

**Task 17. Goals, OKRs, updates.** Nested objectives and key results with roll-up, roles, list and tree, detail page,
Markdown updates with images, cadence prompts, distribution, linking, at-risk rules, evidence gap note, brief strip,
onboarding step, template OKRs.
Acceptance: roll-up math, link permissions, at-risk rules, cadence scheduling, follower distribution tested.

**Task 18. Goal Journals AI.** `draftGoalUpdate`, `generateGoalJournalStory`, `suggestRecordLinks`.
Acceptance: evidence validation; suggestions never auto-confirmed.

### Slice 6: Library and Memory

**Task 19. Learning Library.** Item types, capture by URL (SSRF-safe), quick add, PDF upload, views, reader,
highlights, reflections, AI summary and key ideas, links, learning goals and streaks, notifications, brief and goal tabs.
Acceptance: SSRF guard (private IPs, redirects), size limits, private exclusion from team views and AI.

**Task 20. Capture from anywhere.** Bookmarklet, browser extension (Firefox and Edge stores; Chrome load-unpacked),
Android share target, RSS/OPML, bookmark HTML and CSV import.
Acceptance: importers and extension authentication tested.

**Task 21. Memory.** Types, templates, evidence, supersedes, search, explorer, explicit conversion, notification,
goal decision log, template records.
Acceptance: nothing becomes memory automatically; evidence follows permissions.

### Slice 7: Ask Zehn

**Task 22. Search and Ask Zehn.** Full-text search; `planAskQuery` (filters only), permission-filtered retrieval, link
expansion, streamed cited answers, coverage note, history, saved answers, Save as memory.
Acceptance: no private or other-workspace records; every citation exists and is visible; insufficient-evidence answer;
the storyline question cites article, decision, pull request, goal (E2E).

**Task 23. Standing Questions.** Editor, presets, delivery with subscriber permissions, answer diff, 1:1 timing,
brief and channel delivery.
Acceptance: permissions at delivery time, diff correctness, schedule kinds tested.

**Task 24. Team knowledge.** Proactive discoveries, blocker radar, expertise map (opt-in), Start here pack.
Acceptance: candidate rules, opt-in enforcement, dismissals, citations tested.

### Slice 8: Recaps

**Task 25. Recap engine and contribution record.** Periods and types, deterministic metrics and moments, AI chapters,
How this was counted, generation flow, insufficient-data path, notifications, weekly recap schedule, contribution
record, template recaps, live weekly recap.
Acceptance: metric queries match fixtures; every number has evidence; privacy and insufficient data tested.

**Task 26. Recap stories, sharing, exports.** Story and scroll modes, compare, history, Blobs snapshots at `/r/[token]`,
revocation, social cards, PDF, Markdown (Notion after Task 30).
Acceptance: share page makes no database calls; revoked links stop; exported numbers match; axe passes.

### Slice 9: Insights

**Task 27. Insights.** Nine dimensions with previous-period comparisons, definitions, drill-down, filters, My insights,
experiment markers, custom views and metrics.
Acceptance: definitions match queries; no per-person ranking endpoints; comparisons correct.

### Slice 10: Collaboration and integrations

**Task 28. Collaboration.** Comments, reactions, mentions, threads across shared records.
Acceptance: mentions limited to members who can see the record.

**Task 29. Slack inbound and Linear.** `/truezehn checkin|update|ask`, interactivity, Linear OAuth, webhooks, backfill.
Acceptance: Slack signatures, modal submissions, Linear normalization tested.

**Task 30. Jira, Confluence, Asana, Notion.** OAuth flows, webhooks and refresh, imports and exports, guides.
Acceptance: handshakes, signatures, refresh scheduling, normalization tested.

**Task 31. More connectors.** GitLab, Bitbucket, Azure DevOps, Trello, Shortcut, Google and Outlook Calendar, Zoom,
Bugsnag; Zendesk, Monday, Teamwork only if free API access exists (else Planned).
Acceptance: normalization fixtures per provider; calendar time off feeds skip rules.

### Slice 11: API, agents (part 2), enterprise

**Task 32. Public API, keys, outbound webhooks, custom sources.**
Acceptance: scopes, webhook signature format, idempotency tested.

**Task 33. MCP server, CLI, agent teammates (part 2).** MCP tools including agent briefing and drift check; CLI; AI-tool
setup guides.
Acceptance: tool permissions, drift check fixtures, CLI against a local instance tested.

**Task 34. Governance and enterprise administration.** Export, deletion, retention, audit viewer, access review,
session controls, AI controls, two-factor, SSO presets, SCIM, controls document.
Acceptance: export completeness, deletion cascades, retention, two-factor tested; no SOC 2 claim anywhere.

### Submission

**Task 35. Submission hardening and final production deploy.** Freeze, full E2E and axe on `dev`, every nav item leads
to a finished module, demo AI content current, public visibility, judge login, live workspace synced, gitleaks, repo
public, README, [submission.md](./submission.md), CP3 merge, incognito smoke test, the owner submits.
Acceptance: the submitted URL works in incognito with the judge account.

## Traceability matrix

Tests carry tags such as `@FR-041` in their names. `npm run check:traceability` fails if a requirement whose task is Done
has no tagged test. Status values: Planned, In progress, Done.

| FR | Task | Status |
|---|---|---|
| FR-001 | 4 | Done (create a workspace; demo entry dropped with Task 6) |
| FR-002 | 4, 5 | Done |
| FR-003 | 5 | Done |
| FR-004 | 4, 5 | Done |
| FR-005 | 5, 16 | Done (links; email invites when email is configured) |
| FR-006 | 5 | Done |
| FR-007 | 5, 13 | Done |
| FR-008 | 8 | In progress (from activity records; check-ins, goals, learning join as those modules ship) |
| FR-009 | 7, 8 | Done |
| FR-010 | 8 | Done |
| FR-011 | 8 | Done |
| FR-012 | 8 | Done |
| FR-013 | 14 | Done |
| FR-014 | 14 | In progress (schedule and days done; per-section and source toggles not yet) |
| FR-015 | 16 | Done (brief headline and key points by email, Slack DM, Teams chat) |
| FR-016 | 13, 14 | Done |
| FR-017 | 9 | Done |
| FR-018 | 9 | Done |
| FR-019 | 9 | Done |
| FR-020 | 9 | In progress (custom team questions done; reusable question-set templates not yet) |
| FR-021 | 9 | Done |
| FR-022 | 9, 14 | Done |
| FR-023 | 28 | Done |
| FR-024 | 7, 11 | In progress (manual capture done; GitHub in 11) |
| FR-025 | 7, 11 | In progress (manual records done; GitHub in 11) |
| FR-026 | 7, 11 | In progress (capture idempotency key done; webhooks in 11) |
| FR-027 | 10 | Done |
| FR-028 | 29, 30 | Done |
| FR-029 | 16, 29 | Done |
| FR-030 | 9, 17 | Done (link activity to goal from either side) |
| FR-031 | 32 | Done |
| FR-032 | 19 | Done |
| FR-033 | 19 | Done |
| FR-034 | 19 | Done |
| FR-035 | 19 | Done |
| FR-036 | 19 | Done |
| FR-037 | 19 | Done |
| FR-038 | 19 | Done |
| FR-039 | 19 | Done |
| FR-040 | 20 | Done |
| FR-041 | 17 | Done |
| FR-042 | 17 | Done |
| FR-043 | 17, 19 | Done |
| FR-044 | 17 | Done |
| FR-045 | 17 | Done |
| FR-046 | 18 | Done |
| FR-047 | 18 | Done (suggestions always need confirmation) |
| FR-048 | 21 | Done |
| FR-049 | 22 | Done |
| FR-050 | 22 | Done |
| FR-051 | 22 | Done |
| FR-052 | 21, 22 | Done |
| FR-053 | 24 | Done |
| FR-054 | 22 | Done |
| FR-055 | 32, 33 | Done |
| FR-056 | 25 | Done |
| FR-057 | 25 | Done |
| FR-058 | 25, 26 | Done |
| FR-059 | 26 | Done |
| FR-060 | 25 | Done |
| FR-061 | 25 | Done |
| FR-062 | 26, 30 | Done |
| FR-063 | 27 | Done |
| FR-064 | 27 | Done |
| FR-065 | 28 | Done |
| FR-066 | 13 | Done |
| FR-067 | 26 | Done |
| FR-068 | 32, 33 | Done |
| FR-069 | 12, 32, 33 | Planned |
| FR-070 | 4 | Done |
| FR-071 | 2, 8 | Done |
| FR-072 | 9, 19 | Done |
| FR-073 | 34 | Done |
| FR-074 | 5, 34 | Done |
| FR-075 | 34 | Done |
| FR-076 | 34 | In progress (advanced roles, access review and audit export done; SSO/SAML and SCIM planned) |
| FR-077 | 34 | Done (controls document; no SOC 2 claim, enforced by a test) |
| FR-078 | 13 | In progress (registry with 7 types; modules add theirs as they ship) |
| FR-079 | 13 | Done |
| FR-080 | 13 | Done |
| FR-081 | 14 | Done |
| FR-082 | 14 | Done |
| FR-083 | 14, 25 | Done |
| FR-084 | 14, 17 | Done (goal update reminders; commitment reminders are check-in plan follow-ups) |
| FR-085 | 13, 15, 16 | Done |
| FR-086 | 13, 14, 15, 16 | Done (records, retries at 1/5/30 min, Delivery problems view) |
| FR-087 | 14 | Done |
| FR-088 | 15, 16 | Done |
| FR-089 | 14 | Done |
| FR-090 | 4, 8 | Done |
| FR-091 | 11, 35 | Planned (reduced: judge account and live workspace; no demo template) |
| FR-092 | 4, 5, 16 | Done (email verification and self-service email resets when configured) |
| FR-093 | 4, 11 | Planned |
| FR-094 | 7, 8 | Done |
| FR-095 | 8, 14 | Done |
| FR-096 | 9 | Done |
| FR-097 | 17, 18 | Done |
| FR-098 | 23 | Done |
| FR-099 | 12 | Done |
| FR-100 | 33 | Done |
| FR-101 | 5, 10 | Done |
| FR-102 | 25 | Done |
| FR-103 | 24 | Done |
| FR-104 | 27 | Done |
| FR-105 | 29, 31, 33, 34 | In progress (Slack inbound, Confluence, GitLab, Bitbucket, Azure DevOps, Trello, Shortcut, monday.com, Google and Outlook Calendar, Zoom, Bugsnag, AI-tool MCP guides done; SSO presets in 34; Zendesk and Teamwork planned) |
