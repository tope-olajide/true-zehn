# TrueZehn

**Your team's daily briefing and long-term memory.**

Every morning, TrueZehn tells each person what changed, what needs them and what the team plans.
Over months and years, it keeps what the team decided, learned and shipped, and answers questions
about it with a citation on every sentence.

**Live:** https://truezehn.netlify.app · Built on Netlify for **Netlify Unwrapped 2026** (Work
tools) · Free while in testing; Pro and Business plans are coming soon (`/pricing`) · MIT licensed

---

## The problem: teams do the work, then lose it

Every team keeps its work in a dozen places. Code is in GitHub, tasks in Jira or Linear,
conversations in Slack, plans in Notion, meetings in calendars. Each tool remembers its own part.
Nobody remembers the whole, and that costs teams in ways they rarely measure.

**Mornings start with archaeology.** Before anyone does real work, they scroll through channels,
notifications and dashboards to answer one question: what changed while I was away? Then the team
holds a status meeting to say out loud what the tools already know.

**Blockers wait in silence.** Someone writes "waiting on the API change" in a standup note. The
person who could unblock them never reads it. The task slips a day, then a week, and nobody sees
why until the deadline.

**Decisions evaporate.** A team spends an afternoon deciding not to use a tool, or to ship on the
Free plan first. Three months later the same debate starts again, because the reasoning lives in
a thread nobody can find. When the person who made the call leaves, the reasoning leaves with
them.

**New people start from zero.** A new hire's first weeks go into asking "why is it like this?",
and the answers depend on who happens to remember.

**Good work goes unseen.** At the end of a quarter, recaps and reviews are written from memory.
Recent work and loud work get counted. Steady work, unblocking others and fixes that prevented
outages quietly drop out.

**AI makes it worse when it guesses.** Asking a chatbot "what did we ship last month?" gets a
confident answer with no sources. When it is wrong nobody can tell, and when it is right nobody
can check. Many AI tools also read everything they are connected to, including what the person
asking was never allowed to see.

These aren't small annoyances. They are hours of every person's week, decisions made twice, people
who burn out unnoticed and work nobody gets credit for.

## The solution: one memory the whole team can trust

TrueZehn connects to the tools a team already uses and turns their activity into one shared record
of the team's work. Then it gives that record back to people in the forms they need.

| The problem | What TrueZehn does |
|---|---|
| Mornings start with archaeology | A **Morning Brief** at each person's chosen time: what changed, what needs you, what your team plans. Each point links to the record behind it. Delivered in the app, by browser push, email, Slack or Teams. |
| Status meetings repeat what tools know | **Check-ins** in a minute, from the app or Slack (`/truezehn checkin`). Work from GitHub, Jira, Linear and others is already there, and AI can draft your check-in from it. |
| Blockers wait in silence | When you name the person you're waiting on, the blocker reaches them. The **blocker radar** shows what's stuck across teams. Reminders skip holidays and calendar time off. |
| Decisions evaporate | **Memory** keeps decisions, lessons and processes on purpose. A newer decision replaces an older one without erasing its history. The **MCP drift check** warns an AI coding agent before its plan breaks a recorded decision. |
| New people start from zero | **Ask Zehn** answers plain questions from the team's records, and every claim is cited. A **Start here pack** collects what a newcomer should read first. |
| Good work goes unseen | **Recaps** for any week, month, quarter or year, where every number is counted from records and links to them. A private **contribution record** for each person, and **Insights** with no rankings of people. |
| AI that guesses | AI in TrueZehn only sees records the reader is allowed to see. Every sentence must cite one, or the whole answer is rejected and a rules-based summary is shown instead. |

## What's inside

- **Morning Brief:** a headline and three key points, each citing its evidence. It is written at
  your chosen time, follows your quiet hours and focus mode, and makes no new AI call when nothing
  has changed.
- **Check-ins:** progress, plan and blockers. Team highlights are written from the day's check-ins,
  with a link to each person's check-in.
- **Goal Journals:** objectives and key results whose progress rolls up the tree. Updates with
  confidence levels and images, AI drafts you edit, and a goal's story written from its own updates
  and linked work.
- **Learning Library:** save articles and PDFs, highlight and reflect. AI summaries whose key ideas
  must quote the text. Capture from a bookmarklet, a browser extension, the share menu or imports.
- **Memory:** decisions, lessons and processes, with full-text search across everything you can see.
- **Ask Zehn:** answers that stream in with numbered sources, plus **Standing Questions** answered
  on a schedule (for example, "What's blocking the platform team?" every Monday).
- **Team knowledge:** the blocker radar, an opt-in expertise map, and the Start here pack.
- **Recaps:** story mode, period comparisons, share links that never expose private records, and
  PDF, Markdown and Notion export.
- **Insights:** nine trends with previous-period comparisons, plain definitions, experiment
  markers, saved views and custom metrics.
- **Collaboration:** comments, replies, reactions and @mentions that only reach people who can see
  the record, and a notification centre with per-channel preferences.
- **Your choice of AI model:** each person picks the model that writes their brief, answers and
  drafts, from the live list of models Netlify AI Gateway offers (Anthropic, OpenAI and Google).
  Each model shows a 1 to 5 star rating for how fast it uses credits, and the credits a typical
  brief costs. The instance owner sets the default model and the costliest model people may pick.
- **Integrations:** GitHub, GitLab, Bitbucket, Azure DevOps, Linear, Jira, Confluence, Asana,
  Notion, Trello and Zoom; Slack (with `/truezehn checkin`, `update` and `ask`) and Microsoft
  Teams; Google and Outlook calendars for time off. Coming soon: Shortcut, monday.com and Bugsnag.
- **For builders:** scoped API keys, a REST API (OpenAPI at `/api/v1/openapi.json`), signed
  outbound webhooks, custom sources for any tool that can send JSON, an **MCP server** for Claude
  Code, Cursor, VS Code and Kiro, a one-file **CLI**, and AI agents as teammates with their own
  access.
- **Security and governance:** private, team and workspace visibility on every record, two-factor
  sign-in, access review, export, retention rules, workspace and account deletion, and an audit
  log. TrueZehn is not SOC 2 certified; SSO and SCIM are planned.

User guides: `/docs` in the app (source in [`content/docs`](content/docs)).

---

## How TrueZehn uses Netlify primitives

TrueZehn is built entirely on Netlify's Free plan. Each primitive has a clear job.

### 1. Netlify Database: the team's long-term memory

Netlify Database is the memory in "daily briefing and long-term memory". Everything the team does
lives in one Netlify Postgres database:

- work imported from GitHub, GitLab, Bitbucket, Jira, Confluence, Asana, Notion, Linear and Trello
- check-ins, blockers and plans
- goals and key results
- decisions, lessons and processes
- the Learning Library
- saved Morning Briefs, recaps, comments, reactions and mentions
- notifications, schedules, the audit log and the AI usage ledger

That's 79 tables, defined in Drizzle ORM, with SQL migrations committed to the repo in
`netlify/database/migrations`. Netlify applies them on every deploy. Every deploy preview gets its
own database branch, so every feature was tested against real Postgres without touching
production data.

The database does more than store rows. It enforces the rules that make TrueZehn trustworthy:

- **Privacy is enforced in SQL.** Every record is private, team-only or workspace-wide. Every feed,
  brief, search, Ask Zehn answer, recap and Insights chart filters by the reader's membership and
  visibility inside the query, and the same rule runs again in code before anything is shown. The
  AI is only ever given rows that query returned.
- **Data can't cross workspaces.** Composite foreign keys tie team members, activities, check-ins
  and goals to `(member_id, workspace_id)`, so records from two workspaces can never be linked,
  even by a bug. Goals form a tree through a self-referencing composite foreign key.
- **Nothing happens twice.** Unique idempotency keys mean webhook redeliveries, overlapping
  imports, agent retries and double-clicks insert once (`ON CONFLICT DO NOTHING`). Each scheduled
  run is unique per schedule and time slot, so a retried event can't send a second brief. Delivery
  rows double as a retry queue, and updates are conditional on `status = 'queued'`, so two racing
  retries can't both send. Invites and reset links lock their row (`SELECT … FOR UPDATE`).
- **Search runs in Postgres.** Generated `tsvector` columns with GIN indexes power full-text search
  and Ask Zehn retrieval (`websearch_to_tsquery`, `ts_rank`, `ts_headline`). Library topics are
  JSONB, queried with `@>` containment.
- **Every number traces back to rows.** Recap and Insights numbers are counted by SQL over the
  period and the previous one, and each query returns the rows it counted, so every number links
  to its evidence. Custom metrics compile from whitelisted filters, never free-form SQL, and a unit
  test fails if any code groups results by person.
- **Governance comes from the schema.** Deleting a workspace is one cascading `DELETE`, and a unit
  test reads the Drizzle schema to prove nothing is left behind. Export walks the same schema and
  removes secret columns. Retention rules delete old rows each day.
- **Secrets stay safe at rest.** Integration credentials and channel tokens are encrypted. API
  keys, agent tokens and email codes are stored only as hashes.

To use the Free plan's database time carefully, landing pages, docs and public recap pages never
query the database. Incoming webhooks and agent posts are checked and buffered without waking it,
then written in batches.

### 2. Netlify AI Gateway: reading the memory

AI Gateway turns records into things people read:

- the Morning Brief's headline and key points
- Ask Zehn answers, which stream in as they're written, and Ask Zehn's search planning
- answers to Standing Questions
- Team highlights
- check-in and goal update drafts
- Goal Journal stories
- Library summaries
- recap chapters
- the Start here pack for newcomers
- `/truezehn ask` in Slack

TrueZehn holds no provider API key. Netlify provides the credentials at runtime, and each
provider's official SDK uses them (`@anthropic-ai/sdk`, `openai`, `@google/genai`). Every call runs
on the server, and a unit test fails if client code ever imports the AI modules.

**Model choice.** In **Settings → AI model**, each person chooses which model writes for them. The
list comes live from AI Gateway's providers endpoint, so new models appear without a code change.
Each model shows a 1 to 5 star rating for credit use, from ★☆☆☆☆ "Lightest" to ★★★★★ "Heaviest",
and the credits one Morning Brief costs, worked out from Netlify's published token prices. In
**Instance admin → Usage & limits**, the owner picks the default model and the most expensive
rating people may choose. A pick above that limit, or a model Netlify retires, falls back to the
default.

**AI that can't invent facts:**

- The model gets only records the reader is allowed to see, labelled with short references like
  `E1`. Database IDs never reach the prompt.
- Every sentence must cite one of those references. One unknown citation rejects the whole answer,
  and a rules-based summary is shown instead, with the reason.
- Imported text is marked as data, not instructions, to guard against prompt injection.
- Every AI text is labelled "AI-written" with the model and the time.

**Cost controls.** Each call is logged with its token counts and its estimated credit cost at the
chosen model's price. Calls are checked against a per-person daily cap, a monthly credit budget the
owner sets, and a low-power switch. If nothing changed since the last brief, no AI call is made.
Admin lists recent AI calls that weren't used, with the reason.

### 3. Supporting primitives

- **Netlify Blobs:** buffers incoming webhooks and agent posts so they don't wake the database, and
  holds the secrets used to verify vendor signatures. Stores avatars, goal-update images, uploaded
  Library PDFs and instance flags. Public recap share links read a frozen snapshot from Blobs, so a
  visitor never touches the database, and **Stop sharing** deletes it at once.
- **Async Workloads:** the scheduler. Each person's Morning Brief, check-in reminder and weekly
  planning nudge books one delayed event for its exact time, so nothing polls. It also runs
  12-month history imports, flushes buffered webhooks, delivers outbound webhooks with retries at
  1, 5 and 30 minutes, and retries email, Slack and Teams messages.
- **Scheduled Functions:** one daily maintenance job that catches up on missed runs, applies
  retention, trims old notifications and sends daily digests.
- **Netlify Functions:** run the Next.js app, the REST API, signed webhooks and the MCP server at
  `/api/mcp`. Rate limits in `netlify.toml` protect sign-in and the API.
- **Deploy previews:** every push to `dev` builds a preview with its own database branch.

Full detail, with file paths: [`docs/netlify-primitives.md`](docs/netlify-primitives.md).

---

## Try it

1. Open https://truezehn.netlify.app and sign in with the judge account from the submission form.
2. Start on **Today** to read the Morning Brief, then open a citation to see the record behind it.
3. Ask Zehn something like "What did we ship this week?".
4. Look through **Activity**, **Goals**, **Memory** and **Recaps**, then open a recap in story mode.

## Run it yourself

Requirements: Node 20.9+, a Netlify account (the Free plan works) and the Netlify CLI.

```bash
npm install
npm run secrets            # prints BETTER_AUTH_SECRET, TRUEZEHN_ENCRYPTION_KEY, INSTANCE_SETUP_TOKEN
netlify link               # link to your Netlify project
netlify dev                # app + functions + local database at http://localhost:8888
```

Then open `/setup` and claim the instance with `INSTANCE_SETUP_TOKEN`. Full setup, including
environment variables per deploy context: [`docs/setup/netlify.md`](docs/setup/netlify.md).
Integration apps are registered by the instance owner in **Instance admin → Integration apps**;
each form shows the exact callback and webhook URLs to paste into the vendor's console.

## Tests

```bash
npm run typecheck          # next typegen + tsc
npm run lint
npm test                   # Vitest unit tests: rules, signatures, normalizers, schema checks
npm run check:traceability # every finished requirement has a tagged test
E2E_BASE_URL=https://<preview> E2E_APP_URL=https://<preview> npx playwright test --project desktop
```

## Project docs

- [`docs/product-spec.md`](docs/product-spec.md): requirements (FR-001 to FR-105)
- [`docs/implementation-plan.md`](docs/implementation-plan.md): tasks, status and requirement matrix
- [`docs/architecture.md`](docs/architecture.md): modules, data model and the database cost firewall
- [`docs/netlify-primitives.md`](docs/netlify-primitives.md): every primitive, feature by feature
- [`docs/security-controls.md`](docs/security-controls.md): security and governance controls
- [`docs/feature-log.md`](docs/feature-log.md): every shipped feature, task by task

## License

MIT
