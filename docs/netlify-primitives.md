# How TrueZehn uses Netlify primitives

For the submission question "How does your app use the primitive?". Updated after every task.
Everything here is in the code today; planned uses are marked **(planned, Task N)**.

**Short answer for the form.** TrueZehn's Morning Brief, Team highlights, check-in drafts, goal update drafts, Goal Journal stories, link suggestions and recap chapters are
written by **Netlify AI Gateway** (Anthropic Claude, no provider key, billed in Netlify credits)
from evidence the reader is allowed to see; every AI sentence must cite a record or it's
rejected. All team data, the AI usage ledger and budgets, and every permission check live in
**Netlify Database** (Postgres, 75 tables, 29 migrations applied by Netlify on deploy, an isolated
database branch for each deploy preview). **Blobs** and **Async Workloads** keep the database
asleep on high-traffic paths (webhooks, agent posts) and run long jobs (GitHub backfill).

---

## 1. Netlify AI Gateway

**Setup.** No API key anywhere. On credit-based plans Netlify injects each provider's base URL and
key at runtime; the official SDKs (`@anthropic-ai/sdk`, `openai`, `@google/genai`) pick them up.
Code: `src/server/ai/gateway.ts` (`callModel`, `streamModel`, `aiConfigured`). All calls are
server-only (enforced by `src/server/ai/server-only.test.ts`).

**Model choice.** `src/server/ai/catalog.ts` reads the live model list from
`https://api.netlify.com/api/v1/ai-gateway/providers/detailed` (cached 6 hours), keeps text models
from Anthropic, OpenAI and Gemini whose provider is injected on this deploy, and rates each 1 to 5
stars from its token prices (`src/server/ai/models.ts`, unit-tested). Each person picks a model in
**Settings → AI model** (`user.ai_model`); the owner sets the default and the star limit in
**Admin → Usage & limits** (`instance_settings.limits`). Default: `claude-haiku-5-5`
(`TRUEZEHN_AI_MODEL` overrides). The usage ledger prices each call at its model's rate.

**Features that call the gateway**

| Feature | Where in the app | Code |
|---|---|---|
| Morning Brief headline and 3 key points, each citing evidence | `/w/<ws>/today` (written at each person's scheduled brief time, on first visit, or **Regenerate**; **Send me a test brief now**) | `src/server/brief/service.ts`, `src/server/brief/ai.ts`, `src/server/schedules/engine.ts` |
| Team highlights from the day's check-ins, each point linking to its check-ins | `/w/<ws>/check-ins/team` (**Write highlights**) | `src/server/checkins/ai-service.ts`, `src/server/checkins/ai.ts` |
| Draft from my work (editable check-in draft from your own logged work) | `/w/<ws>/check-ins` | same files |
| Owner health check (one tiny call) | `/admin` → Platform health | `src/server/platform/probes.ts` |
| Goal update drafts (**Draft with AI**, editable, linked work cited as links) | `/w/<ws>/goals/<id>` → Post an update | `src/server/goals/ai-service.ts` (`draftGoalUpdate`), `src/server/goals/ai.ts` |
| Goal Journal story: headline and paragraphs, each citing updates, milestones or linked work; skipped when the journal is unchanged | `/w/<ws>/goals/<id>` → Story tab | same files (`generateGoalJournalStory`, saved in `goal_journal_stories`) |
| Link suggestions for a goal (each needs Confirm or Dismiss; never auto-linked) | `/w/<ws>/goals/<id>` → Linked work → **Suggest links** | same files (`suggestRecordLinks`) |
| Library summary and key ideas, each key idea backed by a quote that must appear in the item's text | `/w/<ws>/library/<id>` → **Summarise with AI** | `src/server/library/service.ts` (`summarizeLearningItem`), `src/server/library/ai.ts` |
| Ask Zehn: **streamed** answers (Messages API streaming through the gateway) citing numbered sources; an unknown citation flags the answer; "INSUFFICIENT" when the sources don't answer | `/w/<ws>/ask` | `src/server/ask/service.ts` (`answerAskQuestion`), `src/app/api/ask/route.ts` (NDJSON stream), `src/server/ai/gateway.ts` (`streamModel`) |
| Ask Zehn query planning: the model may only return filters (terms, dates, kinds, a visible team or project name), validated before use | same page | `src/server/ask/rules.ts` (`parsePlan`), `src/server/ask/service.ts` (`planAskQuery`) |
| Standing Questions: scheduled, cited answers per subscriber from what each can see at delivery; subscribers with identical views share one call | `/w/<ws>/questions` | `src/server/standing/service.ts` |
| Start here pack intro for newcomers, citing the pack's own records; skipped when unchanged | `/w/<ws>/knowledge` | `src/server/knowledge/service.ts` (`generatePack`) |
| Ask Zehn from Slack: `/truezehn ask` replies within Slack's 3 seconds, then the cited answer is written after the response (`after()`) and replaces the placeholder | Slack | `src/server/slack/service.ts` (`handleCommand`), `src/app/api/integrations/slack/commands/route.ts` |
| Discovery phrasing on the Morning Brief, run after the response (`after()`), kept only if it keeps the record titles; cached per person | `/w/<ws>/today` → Worth knowing | same file (`phraseMissing`) |
| Recap and contribution-record chapters: each chapter cites moments (E1…), may only use numbers that were measured by SQL, and is rejected otherwise (rules-based chapters are used instead); too little data writes no AI at all | `/w/<ws>/recaps` → **New recap**, **Contribution record**; weekly recap routine | `src/server/recaps/service.ts` (`generateRecap`), `src/server/recaps/rules.ts` (`parseChapters`, `allowedNumbers`) |

**How the AI is made trustworthy (worth a sentence on the form)**

- **Evidence packets**: the model gets only records the reader can see, as short refs (`E1`, `C2`).
  Private records are never sent, not even the reader's own. Database IDs never reach the prompt.
- **Validated output**: JSON only; every key point must cite 1–3 refs; any unknown ref rejects
  the whole answer. Rejected, failed or blocked calls fall back to a rules-based summary and the
  page says why ("didn't pass our evidence check", "budget used up").
- **Prompt-injection guard**: imported text sits inside `<evidence>` / `<checkins>` delimiters
  and the system prompt says it's data, not instructions.
- **Labelled**: every AI text shows "AI-written" with model and time (`AiLabel`).
- **No wasted calls**: a SHA-256 hash of the evidence packet is saved with each brief; Regenerate
  with nothing new returns "no AI call was made". Highlights do the same.

**Cost controls on top of the gateway** (`src/server/ai/usage.ts`, Admin → Usage & limits)

- Every call (and every skip) is logged in the `ai_usage` table with input/output tokens and an
  estimated credit cost at Netlify's published rate (180 credits per USD).
- Gates before each call: low-power mode (owner only), per-person daily cap (default 30), monthly
  AI budget in credits (default 60). Admin shows month-to-date credits against the budget, plus
  blocked / failed / rejected counts.

**Screenshots for the form**: (1) Morning Brief with the AI-written label and an open
"Evidence" drawer; (2) Admin → Usage & limits with the budget bar; (3) Team highlights with the
person links.

---

## 2. Netlify Database (Postgres)

**Setup.** `@netlify/database` provides the connection (plain `pg` locally via
`@netlify/database-dev`, Neon's pool in functions). Drizzle ORM on top
(`src/server/db/index.ts`). Lazy clients: importing code never connects, so static pages and
prerendering make no database calls.

**Migrations.** 29 SQL migrations in `netlify/database/migrations/`, generated by drizzle-kit and
**applied by Netlify on every deploy**. Each deploy preview gets its **own database branch**, so
previews never touch production data (seen in practice: the preview instance had its own owner
and limits).

**What lives in it (75 tables)**: accounts and sessions (Better Auth), workspaces, members and
roles, nested teams, invites, reset links, audit log, projects, activities, record links, focus,
saved views, saved Morning Briefs (immutable daily snapshots), AI usage ledger, check-ins, plan
items with follow-up states, team questions and answers, team highlights, holidays, leave,
integration apps (encrypted credentials), GitHub connections, identity mapping, sync runs, agents,
personal access tokens (hashes only), notifications, per-channel deliveries, notification
settings, schedules and runs, browser push subscriptions (VAPID keys stored encrypted), email
verification codes (hashes only), personal Slack and Teams links (encrypted destinations), shared
channel posts, Slack/Teams workspace connections (encrypted tokens and webhook URLs), and Goal
Journals (goals nested by a self-referencing composite foreign key, and the Learning Library (items with
JSONB topics queried with `@>` containment and `jsonb_array_elements_text`, highlights, reflections,
reading goals); updates as an append-only
journal, milestones, contributors and followers, stakeholder teams).
Recaps (metrics, moments and chapters as JSONB snapshots, audience fixed at generation; a unique share token when shared), Insights experiment markers, saved Insights views and custom metrics, and comments (one level of replies through a self-referencing foreign key), reactions (composite primary key: one per person, emoji and target) and mentions. Email (Resend) and Slack app credentials are stored encrypted in `integration_apps`.

**Postgres features used on purpose**

- **Transactions with row locks**: invite acceptance and password-reset links lock the row
  (`SELECT … FOR UPDATE`) so two people can't take the last use of a link.
- **Self-referencing composite foreign key**: `goals (parent_id, workspace_id)` references
  `goals (id, workspace_id)`, so a key result can never hang under another workspace's objective;
  roll-up progress is recomputed up the tree on every update.
- **Composite foreign keys**: `team_members`, `activities`, `checkins`, `focus_items` reference
  `(member_id, workspace_id)`, so a team and a member from different workspaces can never be
  linked, even by a bug.
- **Unique idempotency keys**: `activities (workspace_id, idempotency_key)` makes manual
  double-submits, GitHub redeliveries, backfill overlap and agent retries insert once
  (`ON CONFLICT DO NOTHING`); notifications dedupe on `(recipient, dedupe_key)`.
- **Upserts** for check-ins (one per person per day), briefs (one per person, scope and date),
  preferences.
- **Delivery records as a retry queue**: `notification_deliveries` and `channel_posts` keep status,
  attempts and `next_attempt_at` per channel (indexed on `(status, next_attempt_at)`); every update
  is conditional on `status = 'queued'`, so two retries racing can't send twice. The same rows feed
  the admin "Delivery problems" view. Shared-channel posts are unique on
  `(workspace_id, provider, dedupe_key)`.
- **Exactly-once scheduled runs**: `schedule_runs (schedule_id, slot_at)` is unique, so a
  duplicated or retried event inserts nothing and sends nothing; `schedules.version` marks older
  queued events as stale.
- **JSONB** for blockers, plan state, preferences, activity metadata (GitHub login lookups use
  `metadata->>'githubLogin'`).
- **Keyset paging** on `(occurred_at, id)` for the Activity feed; descending indexes for feeds,
  audit and notifications.
- **Generated `tsvector` column + GIN index**: `memory_records.search` (title weighted A, every
  template field weighted B) powers Memory search with `websearch_to_tsquery`, `ts_rank` ordering and
  `ts_headline` snippets (`src/server/memory/service.ts`). The same generated columns on `activities`, `checkins` (progress,
  plan and learning only), `goals`, `goal_updates` and `learning_items` power Search and Ask Zehn
  retrieval (`src/server/ask/search.ts`), each query filtered by the asker's visibility in SQL.
- **Deterministic recap metrics**: every recap number (shipped work, check-ins, memories, learning, people active as a total only) comes from SQL queries over the period and the previous period of equal length, filtered by the audience in SQL; each query returns the counted rows, so every number links to its evidence (`src/server/recaps/service.ts`).
- **Insights in SQL**: nine trend cards (`src/server/insights/service.ts`) count rows over the period and the previous period of the same length, each filtered by the reader's visibility, team, project and topic (`@>` on JSONB topics) in the database. A correlated `NOT EXISTS` subquery finds blockers that wait on someone outside the blocker's team (cross-team dependencies). Custom metrics are whitelisted filters (category, source, project, people or agents) compiled to `count(*)`, never free-form SQL. Nothing groups by person, and a unit test fails if the module ever does.
- **Deletion by cascade, export by schema**: deleting a workspace is one `DELETE`; every workspace table reaches it through `ON DELETE CASCADE`, and a unit test reads the Drizzle schema to prove it. The export walks the same schema (direct `workspace_id` tables and their child tables) and streams JSON with secret columns removed. Retention deletes old rows per workspace from `maintenance.daily`.
- **Visibility in SQL**: every feed and brief query filters by membership and visibility in the
  database (`visibleTo` in `src/server/activity/service.ts`), then the same rule runs again in
  code before display.

**Keeping the database asleep (credit firewall)**: landing and auth pages never query; webhooks
and agent posts buffer in Blobs; the notification bell refreshes on navigation, never on a timer;
low-power and setup flags are read from Blobs.

**Screenshots for the form**: (1) Netlify UI → project → Database (tables/branches); (2) the
migrations folder; (3) Activity feed with filters; (4) Settings → Audit log.

---

## 3. Supporting primitives

- **Netlify Blobs**: avatars (`/api/avatars/<key>`, CDN-cached for a year); instance flags
  (claimed, low-power); goal-update images (served only to members of their workspace); uploaded Library PDFs (served only to people who can see the item); the browser extension zip is built at deploy time and served from the CDN; GitHub webhook secret (encrypted) and webhook buffer keyed by delivery ID;
  agent token index (hashes) and agent request buffer; the Linear webhook secret (encrypted) and a Linear webhook buffer keyed by `Linear-Delivery` ID (same no-database path as GitHub); for Jira, Asana and Notion, one generic webhook route (`/api/webhooks/connect/<provider>`) checks each vendor's signature with secrets kept in Blobs (Atlassian's HS256 JWT, Asana's per-project handshake secret, Notion's verification token) and buffers deliveries in a `connector-buffer` store; **public recap share pages**: sharing writes a frozen snapshot to the `recap-shares` store, and `/r/<token>` (the page, story mode, PDF and social card) reads only that blob, so a public visitor never wakes the database (a unit test walks the route's imports and fails on any database or service module); strong consistency means **Stop sharing** (delete the blob) stops the link on the next request. Store names are prefixed by deploy context.
- **Async Workloads**: `netlify/functions/github-sync.mts` (12-month GitHub backfill, buffered
  webhook flush), `netlify/functions/agent-flush.mts` (buffered agent posts), and
  `netlify/functions/schedule-tick.mts`, the **scheduler**: every personal schedule (Morning Brief,
  check-in reminder, weekly planning, the 3-hour not-viewed nudge) books one *delayed event* for
  its exact next slot, so nothing polls and the database sleeps between runs. Events carry the
  schedule version (stale ones are dropped) and the deploy context (other contexts ignore them);
  long waits hop in bounded steps. The function hands the run to the app over an HMAC-signed
  internal call; the run row is unique per schedule and slot, so retries can't double-send.
  The same function handles `truezehn.standing.tick` for Standing Questions (`standing_runs` is
  unique per question and slot). The weekly recap is one more schedule kind (`weekly_recap`, off by default).
  `netlify/functions/linear-sync.mts` runs the Linear 12-month backfill of completed issues (paged GraphQL, refreshing and storing the rotated OAuth tokens) and the buffered-webhook flush.
  `netlify/functions/connector-sync.mts` is the generic connector engine for Jira, Confluence, Asana, Notion, GitLab, Bitbucket, Azure DevOps, Trello, Shortcut, monday.com, Bugsnag, Zoom and the Google and Outlook calendars (calendar time off is upserted into `leave_periods` on a unique `(member, source, external id)` key, so check-in reminders skip those days): 12-month history imports, buffered-webhook flushes and daily upkeep (Confluence incremental sync, Jira webhook refresh before their 30-day expiry), one event per connection sent by `maintenance.daily`.
  `netlify/functions/webhook-deliver.mts` sends outbound webhooks: each event is frozen in `webhook_deliveries`, delivered from Async Workloads through the pinned-DNS SSRF guard, and retried with delayed events at 1, 5 and 30 minutes (no polling); a conditional `status = 'queued'` update means two racing attempts can't both count.
  `netlify/functions/channel-retry.mts` retries email, Slack and Teams messages: a failed send
  books one delayed event at 1, 5 or 30 minutes (no polling), and the attempt itself books the next.
- **Scheduled Functions**: `netlify/functions/maintenance-daily.mts` (`@daily`), the only timer:
  reconciles missed slots, creates missing routines, trims old notifications and run history,
  sends the daily digests, and retries any channel message whose retry event was lost.
- **MCP server on Netlify**: `/api/mcp` runs the official MCP SDK's web-standard Streamable HTTP transport statelessly in the Next.js server function (a fresh server per request, JSON responses, no SSE), with per-user scoped API keys checked in Netlify Database.
- **Code-based rate limits** (`netlify.toml`): 20/min on `/api/auth/*`, 120/min on `/api/*`.
- **Deploy previews** for every push to `dev`, each with its own database branch.
