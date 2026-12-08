# TrueZehn: Revised Product Specification

**Hackathon:** Netlify Unwrapped 2026, Week 2 (Dec 8 to 14, 2026)
**Theme entered:** Work tools ("Something your team will open every morning")
**Featured primitive named on the submission:** Netlify AI Gateway
**Persistent foundation:** Netlify Database
**Status:** Approved by the product owner and PM on Dec 8, 2026

This document revises the original specification without replacing it. The original stays unchanged at
[Chronicle_Product_Specification_Netlify_Unwrapped_2026.md](./Chronicle_Product_Specification_Netlify_Unwrapped_2026.md)
and is referenced here as "original spec §X". Where the two differ, this document wins.

Related documents:

- [Architecture](./architecture.md)
- [UI/UX specification](./ui-ux-spec.md)
- [Implementation plan and traceability matrix](./implementation-plan.md)
- [Quality requirements](./quality-requirements.md)
- [Credit budget](./operations/credit-budget.md) and [credit log](./operations/credit-log.md)
- [Integration setup guides](./setup/README.md)

---

## 1. Positioning

TrueZehn is a team's daily briefing and long-term memory.

Every morning it tells each person what changed, what needs their attention, and what to focus on. Throughout the day it
collects work activity, check-ins, reading, decisions, and goal progress. Over weeks and months it keeps that record and
turns it into recaps, from a weekly review to a full year in review.

Tagline: **Make the work visible. Keep what the team learns. Tell the story.**

One-line submission description: *Your team's daily briefing and long-term memory: what changed, what matters, what you
learned, and the story of your year.*

### Why it fits Work tools

- The Morning Brief is the front door. It is scheduled, personal, and delivered where people already are (in-app,
  browser push, Teams, Slack, and email once configured).
- Check-ins, attention items, goal update prompts, and Standing Questions give people a reason to return every day.
- Recaps and memory are useful at work: they support planning, reviews, onboarding, and decisions. They are built from
  the same record the daily tools create, so they are not a separate product.

## 2. Three layers on one record

| Layer | Question it answers | Modules |
|---|---|---|
| Daily intelligence | What happened, what matters now, what needs me? | Morning Brief, Check-ins, attention items, notifications |
| Historical intelligence | What happened last week, month, or year? What did we decide and learn? | Activity, Library, Memory, Recaps, search |
| Organizational intelligence | Are goals moving? What patterns are emerging? Who knows what? | Goal Journals, Ask Zehn, Standing Questions, Insights, Teams & People |

All three read the same tables in Netlify Database. AI Gateway turns those records into briefs, answers, summaries, goal
updates, and recap narratives, always with evidence links.

### The morning routine (core loop)

1. During onboarding, each person chooses when and where their Morning Brief arrives (time, working days, timezone,
   channels).
2. At that time, TrueZehn assembles the brief from new records and delivers it.
3. The brief leads to actions: review an attention item, check in, update a goal, read a Standing Question answer.
4. Those actions create new records, which feed tomorrow's brief, the goal journals, and future recaps.

## 3. Feature names

These names are mandatory in the UI, docs, and submission.

| Module | Name |
|---|---|
| Today page and scheduled briefing | **Morning Brief** |
| Daily status updates | **Check-ins** |
| Goals, OKRs, and their update history | **Goal Journals** |
| Conversational, cited Q&A | **Ask Zehn** |
| Saved questions answered on a schedule | **Standing Questions** |
| Decisions and lessons | **Memory** |
| Reading and learning | **Library** |
| Period stories | **Recaps** (the yearly one is "Year in Review") |
| Org chart and profiles | **Teams & People** |
| AI members | **Agent teammates** |

Never use "Echoes", "Goal Stories", "Smart Check-ins", or "Daily Digest" (another company's product names), and never
use "Wrapped" or copy the branding, layouts, or copy of Steady, Spotify, Linear, Notion, or Raycast. The original spec's
"Echoes" requirements are delivered as Ask Zehn and Standing Questions.

## 4. How each Netlify primitive powers the product

| Primitive | Responsibility | Visible proof for judges |
|---|---|---|
| Netlify AI Gateway | Writes the Morning Brief, check-in drafts, Team highlights, cited Ask Zehn answers, Standing Question deliveries, learning summaries, Goal Journal drafts and stories, link suggestions, recap chapters, contribution records, and the Start here pack | Every AI output shows an AI label with the model and time, a "View evidence" control, and a Regenerate action that calls the gateway live |
| Netlify Database | Stores every workspace record: members, teams, activity, check-ins, goals, updates, learning, memory, AI outputs with evidence, notifications, schedules, deliveries, recaps | Records survive refresh, appear across modules, and are traceable from every AI statement back to stored rows |

Netlify Blobs (buffers, snapshots, uploads, counters) and Async Workloads (delayed and retried jobs) support the two
featured primitives. They are not named on the submission.

## 5. Modules and navigation

Sidebar order: Morning Brief, Check-ins, Activity, Goal Journals, Library, Memory, Ask Zehn, Insights, Recaps.
Lower sidebar: Teams & People, Integrations, Settings. Top bar: search, jump menu (Ctrl/Cmd+K), notification centre,
profile menu. A module appears in navigation only once it is finished, which is how the cut line works in production.

Detailed screen behaviour lives in the [UI/UX specification](./ui-ux-spec.md). Original spec §5 still applies where this
document and the UI/UX spec are silent.

## 6. Requirements

Original priorities (P0, P1, P2) are kept for reference. Delivery order follows the slices in the
[implementation plan](./implementation-plan.md); nothing is removed. "Task" is the task that delivers the requirement
(later tasks may extend it).

### 6.1 Original requirements FR-001 to FR-077

| ID | Requirement (short form; full text in original spec §6) | Orig. | Task |
|---|---|---|---|
| FR-001 | Enter a demo workspace or create a workspace | P0 | 4, 6 |
| FR-002 | Workspace, team, member records persisted in Netlify Database | P0 | 4, 5 |
| FR-003 | Multiple teams and members per workspace | P0 | 5 |
| FR-004 | Server-side reads and writes scoped to workspace and authorized user | P0 | 4, 5 |
| FR-005 | Invite members and manage invitation status (links now, email when configured) | P1 | 5, 16 |
| FR-006 | Roles: owner, admin, team lead, member, read-only | P1 | 5 |
| FR-007 | Personal and team preferences, timezone, locale | P1 | 5, 13 |
| FR-008 | Generate a daily brief from persisted activity, learning, goal, check-in records | P0 | 8 |
| FR-009 | Brief has summary, important changes, attention items, suggested focus, evidence | P0 | 7, 8 |
| FR-010 | Regenerate a brief and see when it was generated | P0 | 8 |
| FR-011 | Open the evidence behind each AI statement | P0 | 8 |
| FR-012 | Personal and team brief variants | P1 | 8 |
| FR-013 | Timezone-aware scheduled generation and delivery | P1 | 14 |
| FR-014 | Configurable brief sections and source inclusion | P1 | 14 |
| FR-015 | Deliver briefs through email, Slack, Microsoft Teams | P1 | 16 |
| FR-016 | Daily or weekly cadence and quiet hours | P1 | 13, 14 |
| FR-017 | Create, edit, submit, view a daily check-in | P0 | 9 |
| FR-018 | Progress, plan for today, blockers | P0 | 9 |
| FR-019 | Suggest recent connected activity; select or dismiss | P0 | 9 |
| FR-020 | Custom question sets and team templates | P1 | 9 |
| FR-021 | Optional energy and private reflections with privacy controls | P1 | 9 |
| FR-022 | Quiet mode, focus days, snooze, not working today | P1 | 9, 14 |
| FR-023 | Reactions, comments, mentions on shared check-ins | P1 | 28 |
| FR-024 | Normalize manual and GitHub activity into one event model | P0 | 7, 11 |
| FR-025 | Keep source IDs, URLs, timestamps, actor, evidence metadata | P0 | 7, 11 |
| FR-026 | Prevent duplicate ingestion with idempotency keys | P0 | 7, 11 |
| FR-027 | Unified activity display with time, source, type, actor, project and goal | P0 | 10 |
| FR-028 | Linear, Jira, Asana connectors | P1 | 29, 30 |
| FR-029 | Slack and Microsoft Teams integration | P1 | 16, 29 |
| FR-030 | Attach a PR, ticket, or activity to a check-in or goal | P1 | 9, 17 |
| FR-031 | Custom connector SDK and source mapping | P2 | 32 |
| FR-032 | Save an article URL and create a manual note | P0 | 19 |
| FR-033 | Categorize learning by type, topic, owner, visibility, date | P0 | 19 |
| FR-034 | AI summary and key ideas through AI Gateway | P0 | 19 |
| FR-035 | Edit AI summaries and reflections | P0 | 19 |
| FR-036 | Link learning to a project or goal | P0 | 19 |
| FR-037 | Books, PDFs, papers, newsletters, videos, courses, podcasts, documentation | P1 | 19 |
| FR-038 | Highlights, annotations, notes | P1 | 19 |
| FR-039 | Team libraries, reading goals, optional streaks | P1 | 19 |
| FR-040 | Browser extension, share sheet, RSS, imports | P2 | 20 |
| FR-041 | Create, edit, archive, view goals | P0 | 17 |
| FR-042 | Goals have owner, timeframe, status, description, progress | P0 | 17 |
| FR-043 | Link activities and learning to a goal | P0 | 17, 19 |
| FR-044 | Progress history and supporting records | P0 | 17 |
| FR-045 | Milestones, confidence, team objectives | P1 | 17 |
| FR-046 | Evidence-backed goal story (Goal Journal story) | P1 | 18 |
| FR-047 | Suggest activity and goal links for confirmation | P1 | 18 |
| FR-048 | Curated decisions and lessons with evidence | P0 | 21 |
| FR-049 | Ask questions about the workspace's records (Ask Zehn) | P0 | 22 |
| FR-050 | Answers include evidence links and source dates | P0 | 22 |
| FR-051 | No invented details; coverage limits stated | P0 | 22 |
| FR-052 | Search decisions, project history, lessons | P1 | 21, 22 |
| FR-053 | Proactive related knowledge and potential blockers | P1 | 24 |
| FR-054 | Save an AI answer as a reviewed memory | P1 | 22 |
| FR-055 | Scoped API, CLI, MCP for external agents | P2 | 32, 33 |
| FR-056 | Recap metrics from deterministic queries | P0 | 25 |
| FR-057 | Monthly and year-to-date recaps through AI Gateway | P0 | 25 |
| FR-058 | Story-style recap with chapters and evidence | P0 | 25, 26 |
| FR-059 | Publish a read-only share page | P0 | 26 |
| FR-060 | Daily, weekly, monthly, quarterly, yearly, custom periods | P1 | 25 |
| FR-061 | Individual, team, project, workspace recaps | P1 | 25 |
| FR-062 | Export recaps to PDF, Markdown, Notion | P1 | 26, 30 |
| FR-063 | Goal, delivery, blocker, learning trend insights | P1 | 27 |
| FR-064 | Configurable dashboards and custom metrics | P2 | 27 |
| FR-065 | Comments, reactions, @mentions on shared records | P1 | 28 |
| FR-066 | In-app notifications and preferences | P1 | 13 |
| FR-067 | Private or public recaps with revocable links | P1 | 26 |
| FR-068 | Full REST API, webhooks, CLI, MCP server | P2 | 32, 33 |
| FR-069 | Agent identities and scoped machine permissions | P2 | 12, 32, 33 |
| FR-070 | Authentication for private workspace data | P0 | 4 |
| FR-071 | Secrets and AI calls stay on the server | P0 | 2, 8 |
| FR-072 | User-controlled visibility for learning and personal records | P0 | 9, 19 |
| FR-073 | Export and deletion workflows | P1 | 34 |
| FR-074 | Audit history for sensitive admin actions | P1 | 5, 34 |
| FR-075 | Configurable data retention | P1 | 34 |
| FR-076 | SSO/SAML, SCIM, advanced roles, enterprise audit | P2 | 34 |
| FR-077 | Security programme toward SOC 2; no claim until certified | P2 | 34 |

### 6.2 New requirements FR-078 to FR-105

| ID | Requirement | Task |
|---|---|---|
| FR-078 | Notification type registry: blocker, goal at risk, important activity, mention, check-in due, new learning, decision recorded, brief ready, recap ready, weekly planning, commitment reminder, goal update due, goal update published, standing answer ready, integration problem, agent activity | 13 (types added by their modules) |
| FR-079 | Notification centre: unread badge, filters, categories, timestamps, read/unread, history, deep links | 13 |
| FR-080 | Preferences: category by channel, immediate or digest, quiet hours, focus mode, working days, timezone, per-team overrides, snooze | 13 |
| FR-081 | Personal Morning Brief schedule (time, days, timezone, channels); team and workspace defaults never overwrite personal choices | 14 |
| FR-082 | Check-in reminders only for members who have not submitted; skip leave, holidays, not-working days | 14 |
| FR-083 | Recap-ready and weekly planning reminders | 14, 25 |
| FR-084 | Goal update and commitment reminders | 14, 17 |
| FR-085 | Channels: in-app, browser push, Slack, Teams (Workflows webhook), email (SMTP, optional) | 13, 15, 16 |
| FR-086 | Delivery record per channel with status, retries, dead-letter view, no duplicates | 13 to 16 |
| FR-087 | "Your morning routine" onboarding step | 14 |
| FR-088 | Disabled accounts and disconnected channels stop deliveries and show why | 15, 16 |
| FR-089 | DST-safe, version-stamped scheduling with daily reconciliation | 14 |
| FR-090 | Operator cost controls: AI quotas, monthly AI budget, sign-up caps, low-power mode, usage page | 4, 8 |
| FR-091 | Judge access: judge accounts, resettable demo workspace, read-only live workspace, demo labelling | 6, 11 |
| FR-092 | Username/password sign-in, admin-issued reset links, email features gated on email setup | 4, 5, 16 |
| FR-093 | Instance setup token for the owner; encrypted integration credentials entered in-app; guided setup | 4, 11 |
| FR-094 | Morning Brief layers: headline, 3 key points, sections (Your attention, What moved, What's next, Action items, Your goals, Standing answers), details on demand | 7, 8 |
| FR-095 | Morning Brief modes: 60-second mode, Listen, Since you were away, New since yesterday | 8, 14 |
| FR-096 | Check-ins: plan follow-up, auto-attached activity, Draft from my work, Team highlights, blocker routing, dictation, per-team schedules, PTO and holidays | 9 |
| FR-097 | Goal Journals: OKRs nested to 3 levels with roll-up, followers, stakeholder teams, cadence prompts, Markdown updates with images, AI-drafted updates, distribution, confidence trail, evidence gap note, decision log and learning tabs | 17, 18 |
| FR-098 | Standing Questions: cadence, slot, channels, stored deliveries, answer diff, preset library, "before my 1:1" timing, subscriber permissions at delivery, answers in the brief | 23 |
| FR-099 | Agent teammates: agent members with badge, personal access tokens, creator/admin management, check-ins, activity, goal updates, never inherit human permissions | 12 |
| FR-100 | Agent briefing (MCP context pack) and drift check | 33 |
| FR-101 | Teams & People: org map, team profiles, open and private teams, member profiles, jump menu | 5, 10 |
| FR-102 | Contribution record: evidence-backed, private by default, exportable, linked to personal year in review | 25 |
| FR-103 | Team knowledge: blocker radar, expertise map (opt-in), Start here pack | 24 |
| FR-104 | Insights: nine dimensions, previous-period comparisons, filters, My insights, experiment markers, custom views and metrics | 27 |
| FR-105 | Extended integrations: Slack inbound commands, Confluence, GitLab, Bitbucket, Azure DevOps, Trello, Shortcut, Google and Outlook Calendar, Zoom, Bugsnag, conditional Zendesk/Monday/Teamwork, AI-tool MCP guides, SSO presets | 29, 31, 33, 34 |

Full acceptance criteria for every requirement are in the [implementation plan](./implementation-plan.md).

## 7. Free-plan operating model

TrueZehn is built, submitted, judged, and kept live through Dec 31, 2026 on Netlify's Free plan, with no paid services.

- 300 credits per month, hard limit. If they run out, every project on the Netlify team pauses.
- No upgrades, credit packs, auto-recharge, purchased domains, or paid APIs. The app runs on its free
  `*.netlify.app` address.
- The database should sleep whenever nobody is using the app. Public pages, webhooks, and timers are designed not to wake
  it (see [architecture §4](./architecture.md#4-cost-firewall)).
- Development uses the local database from `netlify dev`. Only three production deploys are planned before the deadline.
- In-app owner controls: AI quotas, a monthly AI budget, sign-up caps, and a low-power mode switch that never needs a
  redeploy.

The budget and daily routine are in [credit-budget.md](./operations/credit-budget.md).

## 8. Judge access

- The submission form includes a `judge` username and a generated password.
- The judge lands in **Northstar Studio**, a fictional sample workspace with a full year of coherent history
  (January to mid-December 2026). Every sample record is labelled "Sample", and a banner on every page says the
  workspace is sample data.
- The judge also sees **TrueZehn build (live)**, a read-only workspace synced from the real
  `tope-olajide/true-zehn` repository through the real GitHub App, including real check-ins posted by TrueZehn's own
  build agent.
- Judges never need to connect GitHub, Slack, Teams, or email. Integrations they could connect show their true status.
- An owner-only "Reset demo data" action restores the sample workspace.

## 9. Integration honesty rules

1. A provider is shown as **Connected** only when TrueZehn holds a working credential and its last check succeeded.
2. A provider without app credentials shows **Not configured** plus its setup guide.
3. A provider with credentials but no workspace connection shows **Ready to connect**.
4. A failing connection shows **Needs attention** with the error and how to fix it.
5. Sample data is never presented as coming from a live integration.
6. Every provider card lists the permissions it requests in plain language.
7. A provider that cannot be built with a free account is listed as **Planned** and is never shown as available.

## 10. Principles kept from the original spec

- Evidence before eloquence: AI never invents events, owners, deadlines, metrics, or decisions.
- A memory, not surveillance: no individual productivity rankings or leaderboards.
- Private by default for reflections, energy, and personal library items.
- Useful, not noisy: few high-signal sections, details on demand.
- Portable knowledge: export and deletion.
- No SOC 2 claim until an independent audit is completed.
- No billing UI before Dec 31, 2026.

## 11. Demo data storyline (Northstar Studio)

- Six fictional personas across Engineering, Product, and Design (they cannot sign in), plus one agent persona,
  "Release Bot".
- Nested teams; four projects: Database Performance, Onboarding Revamp, Mobile Launch (completed), AI Assistant Pilot.
- About 150 activities from January to mid-December 2026; objectives and key results with updates and confidence
  history; 10 to 12 learning items; 4 to 6 decisions and lessons; check-ins with plans, follow-ups, and blockers; an
  experiment marker ("async standups from Oct 1"); Standing Questions with stored answers.
- The core chain for the Ask Zehn demo: a Postgres indexing article is saved, highlighted, and reflected on; it is linked
  to the Database Performance goal; a decision record changes the index strategy; a pull request implements it; the goal
  moves. The question "What influenced our database performance work?" cites the article, decision, pull request, and
  goal.
- Demo AI outputs are produced once by the real AI pipeline after deploy and stored with model and timestamp.
  Regenerate calls AI Gateway live.
