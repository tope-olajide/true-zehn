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

## A morning with TrueZehn

TrueZehn is built to be the first tab a team opens each day. A typical morning:

1. At 08:30, your phone shows a push notification: **your Morning Brief is ready**.
2. The brief's headline says two pull requests merged overnight and one teammate is waiting on
   you. Each point links to the record behind it.
3. You open the blocker, reply in its discussion, and mark the brief reviewed.
4. You check in from Slack with `/truezehn checkin` in under a minute.
5. Before a design meeting, you ask Zehn "Why did we choose Postgres for search?" and get the
   recorded decision, cited, in seconds.

## Everything in the sidebar

### Your day

- **Home:** your workspace at a glance, with a "Finish setting up" prompt until onboarding is done
  and quick links to your teams, profile and settings.
- **Morning Brief** (`/today`): a headline and up to three key points, each citing its evidence,
  then the details: what needs you, what moved since your last working day, your action items and
  what your teams plan next. **Why am I seeing this?** on every item explains the ranking. Switch
  between your brief and your team's, read **Earlier briefs** (saved daily and never rewritten),
  and catch up with **Since you were away**. **Worth knowing** adds heads-ups, such as "there's a
  recorded decision about this", a teammate doing similar work, or a blocker waiting on you for
  3+ days.
- **Check-ins:** progress, plan and blockers in a minute, from the app or Slack. Follow up on your
  last plan (Done, Carry over or Drop), or let AI draft your check-in from the work you logged.
  Name the person you're waiting on and the blocker goes to the top of their brief. Team leads can
  add up to 5 custom questions and set check-in days. The **team view** shows everyone's check-in
  as written, with AI **Team highlights** that link to each check-in. Reminders skip holidays,
  leave and calendar time off.
- **Activity:** the team's timeline, grouped by day: everything imported from your tools plus work
  logged by hand. Views for All, Mine and My teams; filters for dates, team, person, project,
  category, source, and people or agents. Filters live in the address, so a filtered view can be
  shared, and **Saved views** keep them by name. Every item has its own page with links,
  reactions and a discussion.
- **Goal Journals:** goals and OKRs whose progress rolls up from key results. Updates in Markdown
  with images and a confidence level, an **AI draft** from linked work that you edit, a suggested
  "Looks at risk" flag, milestones, contributors and followers. The **Story** tab writes the goal's
  story from its own updates and linked work, and **Suggest links** proposes recent work to link,
  which you confirm or dismiss.
- **Library:** save articles, links, PDFs and notes. Read in a clean reader, save highlights,
  write reflections (private by default), and get an AI summary whose key ideas must quote the
  text. Capture from the bookmarklet, the browser extension, Android's share menu, bookmark and
  file imports, or RSS and Atom feeds. Link what you read to goals, and set a private reading
  goal.
- **Memory:** decisions, lessons and processes, saved on purpose with templates (context,
  alternatives, rationale and consequences for a decision). Attach evidence from work, goals and
  the Library. **Replace with a new version** keeps the old record, marked "Replaced", so the
  reasoning is never lost. Every goal gets a decision log.
- **Ask Zehn:** ask in plain English and follow up like a conversation. Answers stream in with
  numbered sources, and an answer whose citations don't match its sources is flagged. Your
  question history is private, and good answers can be saved or turned into a memory.
- **Insights:** nine trends: Delivery, Goals, Blockers (including median days to clear), Check-in
  rhythm, Learning, Decisions, Collaboration across teams, Focus balance and Agent contributions.
  Each shows the change against the previous period, a chart you can read as a table, **How this
  was counted**, and **See the records**. Add experiment markers ("Async standups from Oct 1"),
  saved views and custom metrics. Totals only, never a ranking of people.
- **Recaps:** a recap for any week, month, quarter, year or custom range, for you, a team or the
  workspace. Every number is counted from records the whole audience can see, and AI chapters may
  only use those numbers. Play it as a full-screen **story**, compare two periods, export PDF,
  Markdown or Notion, or create a share link with a preview card. Your private **contribution
  record** collects your own evidence for reviews, and a private weekly recap of your work can arrive at the end of each week.

### Your team

- **Projects:** every project with the work you can see in it, and a page per project.
- **Team knowledge:** a **Start here** pack per team for newcomers (goals that matter now,
  decisions to know, how we work, recently shipped, worth reading, who to ask), with an optional
  AI welcome. The **blocker radar** shows open blockers by age and who's waiting on whom. The
  **expertise map** is opt-in: people list topics they can help with.
- **Standing Questions:** ask once and get a fresh, cited answer on a schedule, such as "What's
  blocking the platform team?" every Monday, with what changed since last time. Share a question
  with your team or workspace, and each subscriber gets an answer from what they can see.
- **Search:** full-text search across work, check-ins, goals, goal updates, the Library and Memory.
- **Teams & People:** nested teams up to four levels, open or private, a people directory with
  local times and working hours, and an org chart. Each team page shows members, focus this week,
  what shipped, decisions and open blockers.
- **Integrations:** connect the tools below; each has a status, recent syncs, **Sync now**, member
  mapping and a team setting.
- **Settings:** your profile, morning routine (brief time, days, reminders, weekly recap),
  notifications (per category and channel, quiet hours, focus mode and snooze), your **AI model**,
  agents, API keys and webhooks, and for admins: workspace settings, members and roles, invites,
  delivery problems, data and access, and the audit log.

### Around the app

- **Notification centre** and the bell: every notification in one place, each linking to its
  record.
- **Jump menu** (Ctrl or Cmd + K): go to any page, person, team or project, or log work.
- **Discussions** on every record: comments, one level of replies, reactions and @mentions. A
  discussion is exactly as visible as its record.
- **Onboarding:** a few steps for the workspace, your team, your role, your working hours, your
  morning routine, a first goal and something learned.
- **Account:** name, email verification, password, two-factor sign-in, signing out other sessions and
  account deletion.
- **Instance admin** (owner only): platform health, sign-up limits, AI limits and the model
  policy, cost controls, password reset links, and the integration apps.
- **Public pages:** shared recaps at `/r/<token>` (read-only, with story mode and PDF), plus
  Features, Integrations, Use cases, Pricing, Docs and About.

### For builders

- Scoped API keys (`tzak_…`) and a REST API, documented at `/api/v1/openapi.json`.
- Signed outbound webhooks with retries, and **custom sources** for any tool that can send JSON.
- An **MCP server** at `/api/mcp` for Claude Code, Cursor, VS Code and Kiro, with an agent briefing
  and a drift check that warns when a plan conflicts with a recorded decision.
- A one-file **CLI**, and **AI agents as teammates** with their own role, tokens and check-ins.

### Security and governance

Private, team and workspace visibility on every record; two-factor sign-in; access review; export;
retention rules; workspace and account deletion; and an audit log. TrueZehn is not SOC 2
certified; SSO and SCIM are planned.

User guides: `/docs` in the app (source in [`content/docs`](content/docs)).

---

## Integrations: your tools, in one brief

Connect a tool once and its work flows into Activity, the Morning Brief, Ask Zehn and every recap.
Connecting imports the last 12 months, so TrueZehn knows your team from day one. Browse them at
[`/integrations`](https://truezehn.netlify.app/integrations).

| Tool | What it brings to your morning |
|---|---|
| **GitHub** | Opened and merged pull requests, closed issues and published releases, without bots, drafts or "not planned" issues. The app is created in one click from a manifest, with read-only permissions, and new work arrives within about two minutes. |
| **GitLab** | Merged merge requests, credited to their author. |
| **Bitbucket** | Merged pull requests, credited to their author. |
| **Azure DevOps** | Completed pull requests, credited to their author. |
| **Jira** | Issues moved to Done, with a link back and credit to the assignee. TrueZehn registers Jira's webhooks itself and renews them before they expire. |
| **Linear** | Completed issues, credited to the assignee, arriving within about two minutes. |
| **Asana** | Completed tasks, credited to the assignee, with live updates for up to 10 projects. |
| **Trello** | Cards moved to a Done, Complete, Shipped or Released list, credited to whoever moved them. |
| **Confluence** | New pages, credited to the author. One Atlassian app serves Jira and Confluence. |
| **Notion** | New pages you share with TrueZehn, and nothing else. Recaps can also be exported to a Notion page. |
| **Google Calendar** and **Outlook Calendar** | Each person's out-of-office and all-day time-off events become time off, so check-in reminders and the brief skip those days. Nothing else is read. |
| **Zoom** | Cloud recordings of your meetings, with their share link. |
| **Slack** | Decisions and shipped work posted to a channel, notifications and the brief as DMs, and `/truezehn checkin`, `update` and `ask`, acting with your own permissions. |
| **Microsoft Teams** | Channel posts and personal notifications through a Teams workflow, with no Microsoft app registration. |
| **Browser push** | Notifications on phones and computers, even when TrueZehn is closed, following quiet hours and focus mode. |
| **Email (Resend)** | The brief, notifications, digests, invites and password resets, sent only to confirmed addresses. |

Every connector follows the same rules:
- **Read-only:** TrueZehn never writes to your tools, except the Notion recap export you ask for.
- **The right person gets credit:** people are matched by verified email where the tool provides
  it, and admins map the rest.
- **Privacy:** a tool's work can be limited to one team, credentials are stored encrypted, and
  webhooks are checked against their signatures.
- **Nothing counted twice:** redelivered events and overlapping imports are stored once.
- **Your history stays:** disconnecting stops new work, and what was imported remains.

Coming soon: Shortcut, monday.com and Bugsnag.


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
