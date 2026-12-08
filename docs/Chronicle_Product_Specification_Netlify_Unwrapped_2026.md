# TrueZehn
## Product Requirements & Experience Specification
### Netlify Unwrapped 2026 — Track 2: Work Tools or Year in Review

**Working product name:** TrueZehn  
**Tagline:** Make the work visible. Keep what the team learns. Tell the story.  
**Product type:** Team work intelligence, organizational memory, and year-in-review workspace  
**Primary audience:** Startups, software teams, product teams, and distributed teams  
**Document status:** Product and implementation specification for design and engineering handoff  
**Hackathon primitive requirements:** Netlify AI Gateway + Netlify Database (both are core to the product)

---

# 1. Executive Product Definition

TrueZehn is a shared work memory for teams. It gathers evidence of what a team does, what it learns, what it decides, and what it accomplishes, then turns that information into useful daily briefings and meaningful stories over time.

Every morning, a team can open TrueZehn and understand what changed, what matters, what is blocked, and what needs attention. Throughout the day, the team can capture work artifacts, reading, research, decisions, insights, and progress against goals. At any point, TrueZehn can reconstruct the story of a project, a person’s contribution, a quarter, or an entire year.

TrueZehn is not another task manager, another standup form, or a dashboard that counts commits. It is the connecting layer between work activity and organizational learning.

## 1.1 The product promise

> Never lose track of what your team is doing, what it has learned, or how far it has come.

## 1.2 The central product loop

1. **Collect:** Connect work sources and capture human context, reading, learning, and decisions.
2. **Connect:** Relate activities, knowledge, people, projects, goals, and outcomes.
3. **Understand:** Use evidence-backed AI to summarize changes, surface risks, answer questions, and identify meaningful moments.
4. **Act:** Help people decide what needs attention today and what should happen next.
5. **Remember:** Preserve the history so the team can revisit it in future decisions and reviews.
6. **Reflect:** Create daily, weekly, monthly, quarterly, and annual stories from the accumulated record.

The daily briefing and the year-in-review are two views of the same underlying system—not two disconnected features.

## 1.3 Differentiation

TrueZehn’s primary differentiator is the **Work-to-Learning Storyline**: a traceable chain connecting an activity to the context around it.

Example:

- A developer saves an article about PostgreSQL indexing.
- They highlight a useful technique and add a short reflection.
- The learning item is linked to the Database Performance project.
- A technical decision records why the team changed an index strategy.
- A pull request implements the change and is merged.
- The project goal moves forward.
- TrueZehn can later answer, “What influenced our database performance work?” and show the article, note, decision, pull request, and goal update as evidence.

Most tools are optimized for one part of this chain. TrueZehn makes the chain itself the product.

## 1.4 Product principles

- **Evidence before eloquence:** AI can explain records, but must not invent events, achievements, metrics, or decisions.
- **Human context matters:** A commit, ticket, or calendar event is not the complete story. People must be able to add meaning and correct summaries.
- **Useful, not noisy:** The home screen presents a few high-signal sections. Deeper information lives on dedicated pages.
- **A memory, not surveillance:** TrueZehn must not rank people by commits, hours, message counts, or simplistic productivity scores.
- **Private by default:** Personal reflections and sensitive check-in responses are not automatically visible to managers or the whole team.
- **Progressive disclosure:** Show the conclusion first; reveal detail, filters, source records, and settings when requested.
- **Portable knowledge:** Users and workspaces can export their information and control retention.
- **Useful from day one:** A team should be able to start with manual entries and one integration, then add more sources without changing how TrueZehn works.

---

# 2. Hackathon Fit and Non-Negotiable Requirements

TrueZehn is designed for **Netlify Unwrapped Track 2: Work tools or year in review**.

The official Track 2 window is **December 8, 2026, 12:00 a.m. PT through December 14, 2026, 11:59 p.m. PT**. For Lagos/Nigeria time (WAT, UTC+1), the submission deadline converts to **Tuesday, December 15, 2026, 8:59 a.m. WAT**. Netlify’s official clock and published rules govern the contest.

The official rules require the app to be new (created on or after December 1, 2026), deployed on Netlify, publicly accessible and free to use through December 31, 2026, and to use at least one featured primitive for a core feature. If a login is required, test credentials must be included with the submission. Judges score **creativity, meaningful use of the Netlify primitive, and polish equally**. After the Track 2 deadline, do not publish a new production deploy until winners are announced, unless Netlify requests a change.

TrueZehn should use **both required technologies meaningfully**:

### Netlify Database — the persistent source of truth

Netlify Database stores the workspace, members, connected sources, normalized activity, check-ins, learning library, goals, decisions, evidence links, generated briefings, insights, and recaps. The product’s core experience must read and write real records in this database. It must not be a decorative database integration.

### Netlify AI Gateway — the intelligence and storytelling engine

AI Gateway powers the generation and refinement of daily briefings, evidence-backed Echoes answers, learning summaries, decision connections, and recap narratives. TrueZehn must visibly demonstrate these AI features in the product. AI Gateway usage must happen server-side, and generated material must be persisted in Netlify Database with links to its evidence.

**Judging strategy:** Make it immediately obvious to a judge that Netlify Database is powering the live workspace and that Netlify AI Gateway is generating useful, source-grounded outputs. The app should not merely mention these technologies in an About page.

Official references:

- Netlify Unwrapped: https://www.netlify.com/unwrapped/
- Official rules: https://www.netlify.com/unwrapped/rules/
- Netlify AI Gateway: https://docs.netlify.com/build/ai-gateway/overview/
- Netlify Database: https://docs.netlify.com/build/data-and-storage/netlify-database/

---

# 3. Target Users and Jobs to Be Done

## 3.1 Initial target audience

Start with small and medium-sized software and product teams, especially startups and distributed teams. They already produce structured work activity in GitHub and project tools, and they frequently need to explain progress across time zones and disciplines.

TrueZehn can expand to non-technical teams after the core model is proven.

## 3.2 Primary personas

### Team member / individual contributor

Needs to understand personal priorities, share progress without writing repetitive status reports, save useful learning, connect work to goals, and retain a record of contributions.

### Engineering or product lead

Needs a reliable view of progress, dependencies, blockers, project health, and decisions without chasing updates or treating activity volume as productivity.

### Founder / team manager

Needs an organization-level view of what moved, what is at risk, what the team learned, and whether strategic goals are progressing.

### Knowledge contributor

Needs an effortless way to save reading, research, insights, and decisions and make them useful to the team later.

### Workspace administrator

Needs to manage members, teams, roles, connected sources, privacy, retention, and workspace configuration.

## 3.3 Jobs to be done

- “When I start work, show me what changed and what deserves my attention.”
- “When I finish a task, help me connect the work to its project and goal without making me write a report.”
- “When I learn something useful, let me capture it in seconds and find it later.”
- “When a decision is questioned, show the original context and evidence.”
- “When someone asks what we achieved this quarter, reconstruct the answer from real records.”
- “When I join a team, help me understand its projects, decisions, history, and lessons.”
- “When the year ends, show the story of the team—not just a pile of activity counts.”

---

# 4. Product Architecture and Navigation

TrueZehn must be a structured application with dedicated destinations. Do not render every capability, chart, activity type, and setting on one enormous dashboard.

## 4.1 Primary navigation

Use a fixed, collapsible left sidebar with these destinations:

1. **Today** — daily briefing, priorities, and check-in.
2. **Activity** — unified, filterable timeline of work and team events.
3. **Goals** — objectives, milestones, progress, and goal stories.
4. **Library** — reading, research, learning notes, and highlights.
5. **Memory** — decisions, lessons, project history, and connected knowledge.
6. **Echoes** — conversational AI and proactive context discovery.
7. **Insights** — team trends, goal health, blockers, and learning patterns.
8. **Recaps** — weekly, monthly, quarterly, and annual stories.

The lower sidebar contains **Integrations**, **Team & Members**, and **Settings**. A workspace switcher sits above the navigation. The app should support multiple workspaces and multiple teams inside a workspace.

## 4.2 Global application shell

- Left navigation: approximately 240–260 px expanded, 68–76 px collapsed.
- Top bar: current page title/breadcrumb, global search, date or range selector where relevant, notifications, help, and profile menu.
- Main content: fluid width with a comfortable maximum reading width; use a 12-column responsive grid where useful.
- Optional right rail: contextual information only, not a second dashboard. Examples include “Your focus”, selected item details, or source evidence.
- Use drawers or side panels for detail views that should not force a full page navigation.
- Use dedicated detail pages for projects, people, goals, learning items, decisions, and recaps.

## 4.3 Navigation behaviour

- Every navigation destination opens a focused page with its own title, primary action, filters, and empty state.
- Preserve filter state when a user navigates into a record and returns.
- Do not show every possible filter by default. Keep common filters visible and put advanced filters behind a “More filters” control.
- Use tabs for clearly related views, not as a substitute for a proper information hierarchy.
- On narrow screens, switch to a compact sidebar/drawer and single-column content.

---

# 5. Screen-by-Screen UI/UX Specification

## 5.1 Public landing page

The landing page should communicate the product in seconds and let a judge enter the demo immediately.

**Suggested layout:**

1. Minimal top navigation: TrueZehn wordmark, Product, How it works, Sign in, “Explore demo”.
2. Hero: “Your team’s work has a story. TrueZehn helps you see it.” Supporting line explaining daily clarity and long-term memory.
3. A product preview showing a composed daily briefing, not a generic abstract gradient.
4. Three narrative pillars: See what moved / Keep what you learn / Remember what you achieved.
5. A short “How TrueZehn works” strip: Connect → Capture → Connect the dots → Reflect.
6. A Year in Review preview with 2–3 sample story cards.
7. A clear CTA to explore the live demo.
8. Footer with privacy, documentation, and source-code links where available.

Do not create a long marketing page with every feature listed in equal-sized cards. The landing page should be editorial, visual, and concise.

## 5.2 First-run onboarding

Use a guided, multi-step setup. Each step should have one clear decision and an obvious way to skip optional work.

**Step 1 — Welcome:** Explain the outcome TrueZehn provides. Offer “Create a workspace” and “Explore a sample workspace”.

**Step 2 — Workspace:** Workspace name, team name, team timezone, and date/week-start preference.

**Step 3 — Your role:** Individual contributor, team lead, founder, or other. Use this only to tailor defaults, never to infer performance.

**Step 4 — Connect a source:** Recommend GitHub first for the engineering-team path. Allow “Do this later”. Explain requested permissions before OAuth.

**Step 5 — Add a goal:** Create one objective with an owner and a plain-language success measure. This teaches users how work will connect to goals.

**Step 6 — Capture something learned:** Save an article URL, a note, or a book/course entry. This demonstrates the learning dimension immediately.

**Step 7 — Done:** Show the first Today view and explain that TrueZehn improves as sources and human context accumulate.

A demo workspace must be available without a third-party integration. Make it visibly labelled as sample/demo data.

## 5.3 Today — Daily Briefing

This is the primary daily entry point. It should feel like a well-edited morning briefing, not an analytics wall.

**Page hierarchy:**

1. **Greeting and context:** “Good morning, [Name]”, date, current workspace/team, and last-updated timestamp.
2. **Briefing narrative:** One concise AI-generated paragraph explaining the most important changes since the previous briefing. Include a “View evidence” link.
3. **Your attention:** A small prioritized list of blockers, items awaiting review, goal risks, and decisions requiring input. Each item has a reason and a direct link.
4. **What moved:** A compact, chronological set of important changes (merged work, completed milestones, new learning, decision updates, releases). Do not show every raw event here.
5. **Today’s focus:** Personal priorities and relevant team goals. Allow the user to add/reorder priorities.
6. **Team pulse:** A compact summary of check-in completion, team-level progress, and notable updates. Never turn this into a public mood board.
7. **One-line reflection / check-in prompt:** Only when the user’s check-in is due.

**Interactions:**

- “Regenerate briefing” creates a new version using the latest eligible records.
- “Why am I seeing this?” reveals supporting records and the prioritization reason.
- “Mark as reviewed” is available for an attention item where appropriate.
- Users can dismiss an irrelevant suggestion and optionally give a reason.
- A user can switch between “For me” and “Team” without leaving Today.
- Date navigation allows previous days; historical briefings are immutable snapshots unless explicitly regenerated.

**Visual design:** One large but restrained story panel at the top; beneath it, two or three well-spaced sections. Use a narrow right rail on wide screens for “Your focus” or upcoming milestones. Avoid nine KPI tiles and multiple charts on the landing dashboard.

## 5.4 Smart Check-ins

Check-ins should be lightweight and auto-assisted, not a lengthy mandatory form.

**Default prompts:**

- What moved forward since your last check-in?
- What are you focusing on next?
- Is anything blocked or waiting on someone?
- Optional: what did you learn or discover?
- Optional private reflection: energy/mood or focus level.

**Features:**

- AI/source-assisted draft using the member’s own recent activity. The user reviews and edits before sharing.
- Suggested work items can be included or removed individually.
- Support custom questions per team (short text, long text, yes/no, select, optional numeric progress).
- Daily, selected-weekdays, weekly, and custom schedules.
- Team timezone-aware due times and reminders.
- Quiet mode, focus day, snooze, and “not working today” states.
- Individual and team check-in histories.
- Optional private reflections that remain private unless the user explicitly shares them.
- Comments, reactions, and follow-up threads on shared check-ins.
- A team summary groups progress, requests, and blockers without rewriting the original member’s words.

**Important privacy behaviour:** Mood/energy is optional and private by default. Team leads should not see private reflections. Do not infer mood from messages or work activity.

## 5.5 Activity — Unified Timeline

A searchable, filterable timeline combining automated and human-created events.

**Activity types:**

- Code: commits (where available), pull requests, reviews, releases, repository milestones.
- Project work: issues, tasks, project status changes, milestones, due-date changes.
- Team context: check-ins, project updates, decisions, meeting outcomes (when captured), and blockers.
- Learning: saved items, highlights, notes, completed courses, and learning reflections.
- Goals: created, updated, progressed, at risk, completed.
- Manual achievements and launches.

**Filters:** Date range, team, person, project, goal, activity category, source, and “automated / human-added”.

**Views:** “All activity”, “My activity”, “Team activity”, “Project activity”, and saved custom views.

**Timeline card requirements:** Actor, action, object, time, source icon, short summary, optional project/goal chips, and a link to the original record where permitted.

**Detail drawer:** Show the normalized activity, source metadata, raw-source link, any linked goal/project/learning item, AI-generated interpretation (clearly labelled), and comments.

Do not display raw webhook payloads in the normal UI.

## 5.6 Goals — Goals and Goal Stories

Goals connect everyday work to the outcomes the team cares about.

**Goal fields:** Name, description, owner, team, start/end date, status, progress measure, target value (optional), current value (optional), confidence, milestones, related projects, related activities, and visibility.

**Statuses:** Not started, On track, At risk, Off track, Completed, Archived.

**Goal list page:** Show goals grouped by status or team. Provide a compact progress indicator, owner, target date, and latest update. Include a toggle between “My goals”, “Team goals”, and “All goals”.

**Goal detail page:**

- Goal statement and owner.
- Status, confidence, and progress history.
- Milestones and related projects.
- Activity connected to the goal.
- Learning and decisions associated with the goal.
- Narrative section called **Goal Story**: what changed, what contributed, what remains, and what could put the goal at risk.
- Comment thread and update history.

**Goal linking:** Users can manually link a record. TrueZehn can suggest a relation, but the user must confirm it before treating it as an intentional relationship.

## 5.7 Library — Reading and Learning Capture

A dedicated learning area, not an input buried in a dashboard.

**Supported item types:** Articles, newsletters, books, PDFs, research papers, videos, courses, podcasts, documentation, and free-form notes.

**Capture methods:** Paste URL, quick-add form, browser extension/bookmarklet (future), file upload (where supported), manual book/course entry, and import from supported reading tools (future).

**Item metadata:** Title, URL/source, author, publisher, type, topic/tags, date saved, status (To read / Reading / Completed / Archived), owner, visibility, and related project/goal.

**Reading detail view:** Reader-friendly content/metadata, notes, highlights, AI summary, “What I learned” reflection, related items, and linked goals/projects.

**AI-assisted actions:** Summarize, extract key ideas, explain a passage, suggest tags, suggest related goals/projects, and draft a learning reflection. All generated content must be editable and labelled as AI-assisted.

**Learning goals and streaks:** Users can set optional personal/team learning goals (e.g., 2 articles per week or 1 course per quarter). Streaks are optional and must not punish users for taking breaks.

**Library views:** Inbox, Reading, Completed, Highlights, Notes, Team Library, and Saved Searches. A user’s private items must remain private unless shared.

## 5.8 Memory — Organizational Memory

Memory is the curated history of decisions, lessons, project context, and important discoveries.

**Memory types:** Technical decisions, product decisions, lessons learned, incident lessons, project retrospectives, customer insights, process changes, and reusable playbooks.

**Memory record fields:** Title, summary, type, owner/contributor, date, project, goal, related activities, source evidence, visibility, tags, and optional “supersedes” relationship.

**Memory page layout:**

- Search and filters at the top.
- A recent decisions/lessons list.
- Grouping by project, topic, and time.
- A details panel showing the full record and source evidence.
- An optional relationship explorer for a selected record (not a giant graph that dominates the page).

**Capture:** Users can create a memory manually or convert a check-in, discussion note, project update, or AI-suggested insight into a reviewed memory record.

**Decision record template:** Context, decision, alternatives considered, rationale, owner, date, consequences, review date, and links to evidence.

**Lesson record template:** Situation, what happened, what was learned, what will change, and related work.

TrueZehn must not silently convert every chat or event into permanent organizational memory. Persistent memory should be explicitly curated or governed by workspace settings.

## 5.9 Echoes — AI Intelligence

Echoes is TrueZehn’s evidence-backed intelligence layer, not just a generic chatbot.

**Main Echoes screen:**

- Conversation area with a clear question input.
- Suggested prompts relevant to the workspace.
- A compact source/evidence panel alongside the answer on desktop.
- Conversation history and saved answers.
- Filters for time period, team, project, and source.

**Example questions:**

- What changed in engineering since Monday?
- Who needs a response on a blocker? (Only show shared/work-visible blockers and authorized context.)
- What did we ship related to onboarding this quarter?
- Which decisions influenced our authentication architecture?
- What have we learned about AI agents so far?
- Which goals have not had meaningful progress recently?
- What did we learn from the last launch?
- What work is connected to this goal?

**Echoes answer format:**

1. Direct answer.
2. Important context and dates.
3. Sources with labels, timestamps, and links.
4. Confidence/coverage note where records are incomplete.
5. Suggested next actions (optional), never executed without user approval.

**Proactive Echoes:** Surface a small number of useful discoveries, such as “This new article may be relevant to the performance goal” or “This blocker resembles a previously resolved issue.” Every proactive suggestion must explain why it appeared and allow dismissal.

**Agent access:** In the full product, trusted external agents can access TrueZehn through scoped API/MCP permissions. They must not automatically inherit a human user’s access rights.

## 5.10 Insights — Trends and Analytics

Insights answers questions about team progress over time. It must avoid simplistic performance scoring.

**Insight categories:**

- Delivery: releases, completed milestones, cycle movement, and work shipped.
- Goals: goal progress, status changes, milestone trends, and time since last update.
- Blockers: repeated categories, recurring dependencies, average time to resolve (only where timestamps are available), and unresolved blockers.
- Learning: reading/learning activity, subjects explored, completed learning goals, and learning connected to shipped work.
- Team rhythm: check-in participation, update cadence, and cross-team dependencies.
- Work balance: distribution of work types and periods of high interruption where data supports it.

**Rules:**

- Clearly define each metric and the source data included.
- Never equate event count with value or productivity.
- Avoid public individual leaderboards and ranking employees.
- “Overloaded” can only be surfaced as a cautious, explainable signal based on workload assignments and explicit self-reported capacity—not message volume, keystrokes, or commits.
- Let users drill into the records behind a chart.

## 5.11 Recaps — Year in Review and Lookbacks

Recaps should be a signature product experience. It is an interactive narrative with evidence, not a PDF-first report.

**Periods:** Daily, weekly, monthly, quarterly, and yearly. Users can choose custom date ranges.

**Recap types:** Individual, team, project, and whole-workspace.

**Suggested yearly story chapters:**

1. Cover: “Your team’s 2026” and date range.
2. The year at a glance: verified summary metrics.
3. What you shipped: releases, completed projects, merged work, and launches.
4. The big projects: notable projects and their outcomes.
5. What you learned: topics, books, articles, papers, courses, and reflections.
6. Ideas that changed the work: decisions and discoveries that influenced delivery.
7. Goals that moved: completed, progressed, at-risk, and unfinished objectives.
8. Defining moments: a small number of evidence-backed milestones.
9. Lessons worth carrying forward: curated retrospectives and AI-suggested themes.
10. Looking ahead: open goals and recommended questions for next year.
11. Closing card: a shareable summary and invitation to create next year’s goals.

**Storytelling features:**

- Full-screen or focused presentation mode with one chapter per screen.
- Progress indicator and keyboard/touch navigation.
- Chapter navigation for users who prefer scrolling.
- Data visualizations only when they add meaning.
- Shareable public/private web recap, export to PDF, and export to Notion/Markdown in the fuller product.
- Downloadable social cards for individuals and teams.
- Controls to hide sensitive sections or exclude private learning/check-in records.
- Every statistic has a “How this was counted” explanation and an evidence link.
- Every AI-generated interpretation is distinguishable from measured facts and human-authored reflections.

**Recap generation flow:** Select period and audience → preview included sources → generate → review/edit → choose visibility → publish/share/export.

Do not generate a recap when the workspace lacks enough data. Instead, explain what information is available and let the user create a shorter recap from the available period.

## 5.12 Collaboration and Delivery

**In-product:** Comments, reactions, @mentions, notifications, saved items, and shareable links for updates, goals, memories, and recaps.

**Delivery channels in the full product:** Slack, Microsoft Teams, email, and in-app notifications. Users must choose what is sent to each channel and at what cadence.

**Notification preferences:** Immediate, daily digest, weekly digest, or off; per-project/team subscriptions; quiet hours; timezone-aware delivery; and no duplicate notifications when the same content arrives through multiple channels.

**MVP delivery:** In-app briefings and notifications. Add email/Slack delivery only after the core in-app workflow is stable.

## 5.13 Integrations and Custom Sources

**Integration directory:** A dedicated page with categories, connection status, last sync, permissions, and “Manage” actions.

**Initial connector order:**

1. GitHub — first deep connector for the engineering-team demo.
2. Manual capture — always available and essential for learning/decision data.
3. Linear — first project-management connector after GitHub.
4. Jira and Asana — subsequent project management connectors.
5. Slack and Microsoft Teams — check-ins, update delivery, and selected shared context.
6. Notion — documents and knowledge.
7. Reading platforms/RSS — reading library imports.

**GitHub data:** Repositories, pull requests, merged pull requests, reviews, issues, releases, and relevant commit metadata. Include repository, actor, timestamps, title/body excerpts where permitted, URL, and source identifiers.

**Permission display:** Explain read permissions in plain language. Request the narrowest permission set possible. Show connected account, repository scope, last sync, and disconnect option.

**Sync controls:** Initial sync, incremental sync, manual refresh, last successful sync, failure state, retry, and disconnect/revoke.

**Custom sources:** Provide a documented event-ingestion API and webhook contract. A source adapter maps external events into TrueZehn’s normalized activity schema.

## 5.14 Team and Member Pages

**Team page:** Team description, members, current goals, active projects, latest check-ins, significant activity, recent learning, and team recap history.

**Member page:** Profile, timezone, team memberships, shared activity, goals they own/contribute to, public learning/knowledge contributions, and recap history. Private reflections and private library items must never appear here.

## 5.15 Settings and Administration

Settings are separated by category; do not put every switch into one giant form.

- **Workspace:** Name, logo, timezone defaults, week start, date format.
- **Members & roles:** Invite, remove, role changes, team memberships.
- **Teams:** Create teams, assign members, team check-in settings.
- **Integrations:** Connect/disconnect sources, scope, sync settings.
- **Briefings:** Schedule, delivery channels, included activity types, team/person versions.
- **Check-ins:** Questions, cadence, quiet days, privacy defaults.
- **Notifications:** Channel, cadence, quiet hours, subscriptions.
- **Privacy & data:** Export, retention, delete data, private fields, public share controls.
- **Security:** Session controls, access review, audit history; future SSO/SAML/SCIM.
- **AI controls:** AI features on/off, allowed data categories, generated-content retention, model choice where exposed, usage safeguards.
- **Billing/plan:** Future paid tiers; for the hackathon build, this can be omitted or clearly disabled.

---

# 6. Full Feature Requirements

The following requirements describe the complete product direction. Priority labels separate the hackathon release from the subsequent roadmap.

Priority key: **P0** = required for the hackathon’s core vertical slice; **P1** = next product release; **P2** = later platform/enterprise capability.

## 6.1 Workspace and identity

- **FR-001 (P0):** Users can enter a demo workspace or create a workspace.
- **FR-002 (P0):** Workspace, team, and member records are persisted in Netlify Database.
- **FR-003 (P0):** A workspace has multiple teams and members.
- **FR-004 (P0):** All server-side reads and writes are scoped to the active workspace and authorized user.
- **FR-005 (P1):** Invite members by email and manage invitation status.
- **FR-006 (P1):** Support owner, admin, team lead, member, and read-only roles.
- **FR-007 (P1):** Support personal and team-level preferences, timezone, and locale.

## 6.2 Daily Pulse and briefings

- **FR-008 (P0):** Generate a daily briefing from persisted activity, learning, goal, and check-in records.
- **FR-009 (P0):** The briefing contains a summary, important changes, attention items, suggested focus, and evidence references.
- **FR-010 (P0):** The user can regenerate a briefing and view when it was generated.
- **FR-011 (P0):** Users can open the evidence behind each AI-generated statement.
- **FR-012 (P1):** Support personal and team briefing variants.
- **FR-013 (P1):** Support timezone-aware scheduled generation and delivery.
- **FR-014 (P1):** Support configurable sections and source inclusion.
- **FR-015 (P1):** Deliver briefings through email, Slack, and Microsoft Teams.
- **FR-016 (P1):** Support daily/weekly cadence and quiet hours.

## 6.3 Check-ins

- **FR-017 (P0):** Create, edit, submit, and view a daily check-in.
- **FR-018 (P0):** Support yesterday/progress, today/focus, and blockers.
- **FR-019 (P0):** Suggest recent connected activity and let users select or dismiss suggestions.
- **FR-020 (P1):** Support custom question sets and team-specific templates.
- **FR-021 (P1):** Support optional mood/energy and private reflections with explicit privacy controls.
- **FR-022 (P1):** Support quiet mode, focus days, snooze, and not-working-today.
- **FR-023 (P1):** Support reactions, comments, and mentions on shared check-ins.

## 6.4 Activity and integrations

- **FR-024 (P0):** Normalize manual activity and GitHub activity into a common event model.
- **FR-025 (P0):** Preserve source identifiers, original URLs, timestamps, actor, and evidence metadata.
- **FR-026 (P0):** Prevent duplicate ingestion using source-specific idempotency keys.
- **FR-027 (P0):** Display unified activity with time, source, type, actor, and project/goal relation.
- **FR-028 (P1):** Add Linear, Jira, and Asana connectors.
- **FR-029 (P1):** Add Slack and Microsoft Teams integration.
- **FR-030 (P1):** Allow a user to attach a pull request, ticket, or activity to a check-in or goal.
- **FR-031 (P2):** Provide a custom connector SDK and source mapping configuration.

## 6.5 Learning and reading

- **FR-032 (P0):** Save an article URL and create a manual note/learning item.
- **FR-033 (P0):** Categorize learning by type, topic, owner, visibility, and date.
- **FR-034 (P0):** Generate an AI summary and suggested key ideas using AI Gateway.
- **FR-035 (P0):** Allow user editing of AI summaries and reflections.
- **FR-036 (P0):** Link a learning item to a project or goal.
- **FR-037 (P1):** Support books, PDFs, papers, newsletters, videos, courses, podcasts, and documentation.
- **FR-038 (P1):** Support highlights, annotations, and notes.
- **FR-039 (P1):** Support team learning libraries, reading goals, and optional streaks.
- **FR-040 (P2):** Add browser extension, mobile share sheet, RSS, and import integrations.

## 6.6 Goals and goal stories

- **FR-041 (P0):** Create, edit, archive, and view goals.
- **FR-042 (P0):** Goals have an owner, timeframe, status, description, and progress value or measure.
- **FR-043 (P0):** Link activities and learning items to a goal.
- **FR-044 (P0):** Show progress history and supporting records.
- **FR-045 (P1):** Support milestones, confidence, and team objectives.
- **FR-046 (P1):** Generate an evidence-backed Goal Story.
- **FR-047 (P1):** Suggest likely activity/goal links for user confirmation.

## 6.7 Memory and Echoes AI

- **FR-048 (P0):** Save curated decisions and lessons with source evidence.
- **FR-049 (P0):** Ask TrueZehn questions about the demo workspace’s persisted records.
- **FR-050 (P0):** Echoes answers include evidence links and source dates.
- **FR-051 (P0):** Echoes refuses to invent details when records are missing and communicates coverage limits.
- **FR-052 (P1):** Search decisions, project history, and lessons across a workspace.
- **FR-053 (P1):** Proactively suggest related knowledge and potential blockers.
- **FR-054 (P1):** Allow users to save an AI answer as a reviewed memory record.
- **FR-055 (P2):** Provide scoped API, CLI, and MCP access for external agents.

## 6.8 Insights and recaps

- **FR-056 (P0):** Calculate recap metrics from database records using deterministic queries.
- **FR-057 (P0):** Generate a monthly/year-to-date sample recap using Netlify AI Gateway.
- **FR-058 (P0):** Create a story-style recap with multiple chapters and evidence.
- **FR-059 (P0):** Allow an authorized user to publish a read-only share page.
- **FR-060 (P1):** Support daily, weekly, monthly, quarterly, yearly, and custom periods.
- **FR-061 (P1):** Support individual, team, project, and workspace recap types.
- **FR-062 (P1):** Export recap to PDF and Markdown/Notion-compatible format.
- **FR-063 (P1):** Provide goal, delivery, blocker, and learning trend insights.
- **FR-064 (P2):** Provide configurable analytics dashboards and custom metrics.

## 6.9 Collaboration and platform

- **FR-065 (P1):** Comments, reactions, and @mentions on shared records.
- **FR-066 (P1):** In-app notifications and personal notification preferences.
- **FR-067 (P1):** Share private or public recaps with revocable links.
- **FR-068 (P2):** Full REST API, webhooks, CLI, and MCP server.
- **FR-069 (P2):** Agent identities and scoped machine-to-machine permissions.

## 6.10 Security and administration

- **FR-070 (P0):** Enforce authentication for private workspace data.
- **FR-071 (P0):** Keep all privileged integration secrets and AI calls on the server.
- **FR-072 (P0):** Provide user-controlled visibility for learning and personal records.
- **FR-073 (P1):** Provide export and deletion workflows.
- **FR-074 (P1):** Provide audit history for sensitive administrative actions.
- **FR-075 (P1):** Provide configurable data retention controls.
- **FR-076 (P2):** Support SSO/SAML, SCIM, advanced role policies, and enterprise audit capabilities.
- **FR-077 (P2):** Work toward SOC 2 Type II through a formal security programme. Do not claim certification until it is independently achieved.

---

# 7. Hackathon Build Scope: The Vertical Slice to Ship

The complete product is ambitious. The hackathon build should be a coherent, working vertical slice that demonstrates the product’s signature experience rather than a set of disconnected mock screens.

## 7.1 The minimum impressive end-to-end journey

A judge should be able to:

1. Open TrueZehn and enter a clearly labelled sample workspace without needing an external account.
2. See an attractive Today briefing generated from real rows stored in Netlify Database.
3. Open a briefing item and inspect the actual events behind it.
4. Add or edit a check-in.
5. Browse an Activity timeline containing source-labelled events.
6. Save an article/learning item and generate an AI summary.
7. Create or inspect a goal and link work/learning to it.
8. Ask Echoes a question and receive a source-backed answer.
9. Open a visually memorable year-in-review/period recap and navigate its chapters.
10. Publish a read-only recap link or download/share a recap card.

At least one real connector should be implemented if feasible—GitHub is the recommended first connector. If real OAuth is not completed in the hackathon window, the app must still have a genuinely functional manual capture workflow and an obviously labelled sample workspace; do not represent seeded events as live integrations.

## 7.2 P0 feature boundary

**Build for judging:**

- Demo workspace and seeded, coherent sample data.
- Authentication or an explicit read-only demo path plus a test account for write interactions.
- Today page with AI-generated briefing.
- Activity feed with filters and detail/evidence view.
- Smart check-in form with activity suggestions.
- Learning Library with URL/note capture and AI summary.
- Goals with activity/learning relationships.
- Memory records for decisions and lessons.
- Echoes Q&A using actual database retrieval and cited evidence.
- One interactive period recap, ideally the 2026 year-to-date story with realistic seeded history.
- Read-only recap sharing.
- Workspace/privacy/integration settings at a minimal but functional level.
- Netlify Database persistence and AI Gateway-powered generation.

**Keep for P1/P2 unless core work is already solid:**

- Native Slack/Teams apps and bidirectional sync.
- Full Linear/Jira/Asana integration suite.
- Browser extension and mobile share sheet.
- Full public API, CLI, MCP, and external agent identities.
- Formal SOC 2 programme, SSO/SAML, and SCIM.
- PDF rendering if the interactive story is not yet polished.

The roadmap retains these features; this boundary prevents the hackathon submission from becoming a collection of half-working integrations.

## 7.3 Demo data strategy

Create a sample workspace such as **Northstar Studio** with:

- 5–7 fictional team members across Engineering, Product, and Design.
- 3 active projects and 1 completed project.
- 3–4 goals with different statuses.
- 30–50 dated activity records distributed over several months.
- 8–12 learning items across articles, videos, and books.
- 3–5 decisions/lessons.
- 5–8 check-ins, including a few shared blockers.
- A small number of meaningful relationships between reading, decisions, work, and goals.

Seed a coherent timeline, not random fake numbers. For example, one learning item should influence a decision, which links to a pull request or project event and contributes to a goal. Mark the workspace and its data as sample content. Provide a “Reset demo data” option for judges if the demo account can be modified.

---

# 8. AI Specification — Echoes and the Narrative Engine

## 8.1 AI Gateway usage must be meaningful

Use Netlify AI Gateway for the features that define TrueZehn:

1. Daily briefing synthesis.
2. Learning-item summaries and extraction of key ideas.
3. Echoes question answering over retrieved workspace records.
4. Goal Story and recap narrative generation.
5. Optional classification and relationship suggestions.

The database query layer—not the model—calculates exact counts, percentages, date ranges, and progress values. The model receives those calculated values and a bounded set of relevant evidence, then explains them.

## 8.2 AI service boundaries

Create a server-side AI service layer with named operations:

- `generateDailyBriefing(workspaceId, date, audience)`
- `summarizeLearningItem(itemId)`
- `answerEchoesQuestion(workspaceId, userId, question, filters)`
- `generateGoalStory(goalId, period)`
- `generateRecap(workspaceId, period, audience)`
- `suggestRecordLinks(recordId)`

Every operation must:

- Verify authorization before retrieving data.
- Query the database for eligible source records.
- Apply visibility and workspace rules before constructing a prompt.
- Send only the minimum necessary context to the model.
- Validate the response against a strict schema.
- Verify referenced evidence IDs exist and are visible to the requester.
- Persist generated output and metadata.
- Handle model errors, throttling, malformed output, and empty context gracefully.

## 8.3 Daily briefing generation pipeline

1. Receive a workspace, date, timezone, and audience.
2. Retrieve activity since the previous briefing, relevant open blockers, goal changes, new learning, and shared check-ins.
3. Calculate exact metrics in SQL.
4. Rank candidate events using deterministic rules: shipped/released work, goal milestone, important status change, explicit blocker, notable learning/decision, and overdue dependency.
5. Remove duplicates and exclude private records.
6. Build a compact evidence packet with each record’s ID, type, date, actor, summary, source, project/goal context, and URL.
7. Call AI Gateway to produce a concise narrative and prioritized sections.
8. Validate output. Reject claims whose evidence IDs are not in the packet.
9. Save the briefing and its evidence references in Netlify Database.
10. Return the briefing to the client, with a “Generated at” timestamp and “View sources” controls.

Expected structured output:

- `headline`
- `summary`
- `highlights[]` (title, explanation, evidenceIds, category)
- `attentionItems[]` (title, reason, urgency, evidenceIds, suggestedAction)
- `todayFocus[]` (suggestion, reason, optional goalId)
- `teamThemes[]`
- `coverageNote`

Do not let the AI invent a task owner, deadline, status, project, or achievement. Suggestions must be presented as suggestions, not facts.

## 8.4 Echoes retrieval and answer pipeline

- Start with a permission-filtered structured query across activities, check-ins, goals, learning items, memories, and recaps.
- Use PostgreSQL full-text search for the first release; add embeddings/pgvector only if semantic search materially improves the demo.
- Fetch a bounded number of relevant records and adjacent records connected by explicit relationships.
- Construct a prompt with the user’s question, requested timeframe, authorized facts, and evidence IDs.
- Ask the model to answer only from supplied evidence.
- Return citations with record title, type, date, source, and route/URL.
- If evidence is insufficient, respond with what is known, what is missing, and which source is not connected.

Do not use a free-form LLM response as a database query. Do not give the model unrestricted SQL access. If tool/function calling is later added, expose narrowly scoped, validated application tools.

## 8.5 Year-in-review narrative pipeline

Use a two-stage design inspired by proven recap products:

**Stage A — deterministic story candidate selection:** Query facts and calculate candidate moments. Examples: biggest release month, first completed goal, important project launch, learning topic that appeared repeatedly, a decision followed by delivery, or a project that changed direction. Rank candidates by data strength, significance, variety, and evidence availability.

**Stage B — AI narrative:** Send the shortlisted facts and evidence to AI Gateway. Ask for a human, specific, non-generic narrative. Do not ask the model to calculate counts. Validate every factual reference before saving.

This approach is inspired by Spotify Engineering’s description of selecting remarkable moments through heuristics before generating narratives grounded in listening history. TrueZehn should adapt the method to work records, not copy Spotify’s content or visual identity.

## 8.6 Model configuration and cost controls

- Keep model IDs in server-side configuration, not scattered through components.
- Use a fast/low-cost model for routine summarization and a stronger model only for complex synthesis if needed.
- Allow model changes without changing product logic.
- Limit context size and number of records.
- Cache/reuse generated results until source data changes or the user explicitly regenerates.
- Debounce and rate-limit Echoes requests.
- Limit prompt length and request frequency per user/workspace.
- Show a graceful fallback when AI Gateway is unavailable: display source records and computed metrics without fabricated prose.
- Track AI requests and usage metadata in the app; also monitor Netlify’s AI usage dashboard.

Netlify’s current documentation states that AI Gateway calls are billed against the team’s credit quota, rate limits are shared across projects on the team, the current input context limit is 200,000 tokens, and a production deploy is required to activate the gateway. The gateway documentation also says it does not store prompts or model outputs, so TrueZehn must persist any generated output it needs to retain in its own database under the workspace’s privacy policy. Confirm the current model catalogue and pricing in the Netlify dashboard before final model selection.

---

# 9. Data Model and Netlify Database Specification

## 9.1 Database choice

Use Netlify Database as the canonical PostgreSQL database. The current Netlify docs describe it as managed Postgres with built-in provisioning, automatic migrations, and database branching for deploy previews. The documented setup supports `@netlify/database`; the CLI setup can select Drizzle ORM or direct SQL. Drizzle has a native adapter through `drizzle-orm/netlify-db`.

Recommended approach:

- `@netlify/database` for platform-managed connection configuration.
- Drizzle ORM for typed schema and queries.
- Netlify’s migration workflow under `netlify/database/migrations/`.
- `netlify dev` for local development against the local database environment.
- Do not introduce Prisma or a second migration system for the hackathon build.

## 9.2 Core tables

All tenant-owned records must include `workspace_id`, and access must be checked server-side on every operation. Prefer composite foreign keys where appropriate so a record cannot accidentally link to an object from another workspace.

### Identity and workspace

- `users`: id, name, email, avatar_url, timezone, created_at, updated_at.
- `workspaces`: id, name, slug, logo_url, timezone, week_start, created_by, created_at.
- `workspace_members`: id, workspace_id, user_id, role, status, joined_at.
- `teams`: id, workspace_id, name, description, timezone, created_at.
- `team_members`: id, workspace_id, team_id, user_id, role, joined_at.
- `invitations`: id, workspace_id, email, role, token_hash, expires_at, accepted_at.

### Connected sources and ingestion

- `integrations`: id, workspace_id, provider, external_account_id, display_name, status, scopes, last_synced_at, created_by, created_at.
- `integration_secrets`: encrypted token/secret material only; never return it to the browser. Keep encryption key in Netlify environment variables.
- `sync_runs`: id, workspace_id, integration_id, started_at, completed_at, status, records_read, records_created, records_updated, error_code, error_summary.
- `external_events`: id, workspace_id, integration_id, provider, external_event_id, event_type, occurred_at, received_at, payload_hash, processed_at, processing_status. Store a minimal raw payload only when required and with a retention policy.

### Normalized activity and projects

- `projects`: id, workspace_id, team_id, name, description, status, owner_id, start_date, target_date, external_source, external_id.
- `activities`: id, workspace_id, team_id, actor_id, project_id, type, title, summary, occurred_at, source_provider, source_external_id, source_url, visibility, metadata_json, created_at.
- `activity_links`: id, workspace_id, activity_id, linked_record_type, linked_record_id, relation_type, created_by, confirmed_at.

### Check-ins

- `checkin_templates`: id, workspace_id, team_id, name, schedule_json, questions_json, enabled.
- `checkins`: id, workspace_id, team_id, user_id, template_id, period_start, period_end, status, submitted_at, visibility.
- `checkin_answers`: id, workspace_id, checkin_id, question_key, answer_text, answer_json, visibility.

### Goals and milestones

- `goals`: id, workspace_id, team_id, title, description, owner_id, status, confidence, metric_name, baseline_value, current_value, target_value, unit, start_date, target_date, visibility.
- `goal_milestones`: id, workspace_id, goal_id, title, status, due_date, completed_at.
- `goal_updates`: id, workspace_id, goal_id, author_id, status, progress_value, narrative, created_at.

### Learning and knowledge

- `learning_items`: id, workspace_id, owner_id, team_id, title, url, content_type, author, publisher, summary, status, visibility, saved_at, completed_at, metadata_json.
- `learning_highlights`: id, workspace_id, learning_item_id, user_id, highlight_text, note, location_ref, created_at, visibility.
- `learning_reflections`: id, workspace_id, learning_item_id, user_id, reflection_text, created_at, visibility.
- `memory_records`: id, workspace_id, owner_id, team_id, project_id, goal_id, type, title, summary, body, decision_date, visibility, created_at, updated_at.
- `memory_evidence`: id, workspace_id, memory_record_id, evidence_type, evidence_id, source_url, created_at.

### AI output, sharing, and collaboration

- `briefings`: id, workspace_id, user_id nullable, team_id nullable, briefing_date, audience, headline, body_json, model_id, prompt_version, status, generated_at, regenerated_from_id.
- `briefing_evidence`: id, workspace_id, briefing_id, record_type, record_id, relevance_reason.
- `echoes_conversations`: id, workspace_id, user_id, title, created_at, updated_at.
- `echoes_messages`: id, workspace_id, conversation_id, role, content, model_id, created_at.
- `echoes_citations`: id, workspace_id, message_id, record_type, record_id, source_url, quote_or_excerpt.
- `recaps`: id, workspace_id, owner_id, team_id nullable, project_id nullable, period_type, period_start, period_end, title, story_json, visibility, share_token_hash, status, generated_at, published_at.
- `recap_evidence`: id, workspace_id, recap_id, chapter_key, record_type, record_id, explanation.
- `comments`: id, workspace_id, author_id, target_type, target_id, body, created_at.
- `reactions`: id, workspace_id, user_id, target_type, target_id, reaction, created_at.
- `notifications`: id, workspace_id, user_id, type, payload_json, read_at, created_at.
- `audit_logs`: id, workspace_id, actor_id, action, target_type, target_id, metadata_json, created_at.
- `user_preferences`: id, user_id, workspace_id, preferences_json, updated_at.

## 9.3 Data integrity and indexing

- Unique index on `(workspace_id, provider, external_event_id)` for idempotent ingestion.
- Index activities by `(workspace_id, occurred_at DESC)`, `(workspace_id, team_id, occurred_at DESC)`, `(workspace_id, actor_id, occurred_at DESC)`, and `(workspace_id, project_id, occurred_at DESC)`.
- Index goals by workspace/status/target date.
- Index learning items by workspace/owner/status/saved date.
- Add PostgreSQL full-text indexes for activity titles/summaries, learning titles/summaries, and memory titles/bodies.
- Add indexes for all foreign keys and relationship lookups.
- Use UTC timestamps for stored events; convert to user/workspace timezone only for display and schedule calculations.
- Use database transactions for related writes, such as creating a recap and its evidence links.
- Apply retention and deletion policies to raw payloads, tokens, check-ins, and generated content.

## 9.4 Tenant and permission enforcement

- Never trust `workspace_id` sent by the browser without validating membership.
- Every server query must scope by the authenticated user's workspace membership and the record's visibility.
- Enforce ownership/role checks in the server service layer; do not rely on hidden UI controls.
- Private library items and private reflections must be excluded before AI context is assembled.
- Public recap pages must expose only explicitly published recap content, not query live workspace tables.
- Keep a clear audit trail for integration changes, member/role changes, exports, deletes, and public sharing.

---

# 10. Technical Architecture on Netlify

## 10.1 Recommended stack

- **Framework:** Next.js App Router + TypeScript.
- **UI:** Tailwind CSS + shadcn/ui + Lucide icons.
- **Database:** Netlify Database (managed Postgres).
- **ORM:** Drizzle ORM using the Netlify Database adapter.
- **AI:** Netlify AI Gateway with a server-side provider SDK.
- **Authentication:** Better Auth or another Next.js-compatible auth implementation with a supported PostgreSQL/Drizzle adapter. Validate the chosen auth adapter against the current Netlify Database runtime before locking it in.
- **Validation:** Zod for form inputs, API contracts, and AI output validation.
- **Charts:** Lightweight chart library such as Recharts, only on the dedicated Insights page.
- **Deployment:** Netlify with the supported Next.js adapter.

Netlify currently documents full support for the Next.js App Router and server-side functionality through its adapter. Netlify Database and AI Gateway both expose server-side usage patterns suitable for this architecture.

## 10.2 Request architecture

**Browser** → Next.js Server Component / Route Handler / Server Action → authorization/service layer → Drizzle → Netlify Database.

For AI actions:

**Browser** → authenticated server endpoint → authorization → database retrieval and deterministic calculations → Netlify AI Gateway → response validation → save output and evidence in Netlify Database → return to browser.

No provider API key, database connection string, GitHub token, or encryption key may be exposed to client-side JavaScript.

## 10.3 Netlify Database setup

Use the current documented setup path:

1. Create the Netlify project and deploy an initial production version so the Netlify environment is established.
2. Run `netlify database init` for an existing project.
3. Select Drizzle ORM or direct SQL. TrueZehn should use Drizzle for type-safe schema and queries.
4. Use `@netlify/database` and Drizzle’s `drizzle-orm/netlify-db` adapter.
5. Keep schema changes in the documented `netlify/database/migrations/` location.
6. Use `netlify dev` for local development.
7. Validate migrations in deploy previews before publishing production changes.

Netlify Database automatically creates an isolated database branch for deploy previews and applies migrations as part of the deploy lifecycle. Use this to protect production data during iteration. Keep migrations backwards-compatible where practical.

## 10.4 Netlify AI Gateway setup

- Use a supported official provider SDK from server-side code.
- Let the Netlify runtime inject the provider API key and base URL, or explicitly use the gateway-specific variables if necessary.
- Do not hardcode model IDs across features; centralize them in an AI configuration module.
- Use a production deploy at least once because Netlify documents that AI Gateway activation requires a production deployment.
- Add function-level rate limits and application-level request quotas.
- Monitor team-level AI Gateway usage and credit consumption.
- Persist generated outputs in TrueZehn’s database because AI Gateway does not retain prompts or outputs for the product.

Netlify documents that supported SDKs can use automatically injected environment variables, that prompts and outputs are not stored by AI Gateway, and that plan-based rate limits apply across the team’s projects. Avoid expensive, unbounded model calls from user-triggered page renders.

## 10.5 Scheduled briefings

For the complete product, use Netlify Scheduled Functions to identify workspaces whose digest is due. Scheduled Functions run in UTC. Store each workspace’s timezone and scheduled local delivery time, then calculate which workspaces are due on each invocation.

Important platform constraint: Netlify documents a 30-second execution limit for Scheduled Functions. Keep the scheduler lightweight; for larger workloads, dispatch bounded background jobs rather than generating many briefings in one invocation. Scheduled Functions only run on published deploys; test the handler manually during development. For the hackathon build, expose an explicit “Generate briefing” button so judges do not have to wait for a cron schedule.

## 10.6 Suggested project organization

```text
src/
  app/
    (marketing)/
    (auth)/
    (workspace)/
      today/
      activity/
      goals/
      library/
      memory/
      echoes/
      insights/
      recaps/
      integrations/
      settings/
    api/
  components/
    app-shell/
    navigation/
    today/
    activity/
    checkins/
    goals/
    library/
    memory/
    echoes/
    recaps/
    insights/
    shared/
  server/
    auth/
    authorization/
    db/
    integrations/
    ai/
    ingestion/
    services/
    validators/
  lib/
    dates/
    formatting/
    permissions/
    constants/
netlify/
  database/
    migrations/
  functions/
    scheduled-digests.ts
```

The exact folder structure can change, but keep database, authorization, ingestion, and AI logic out of presentation components.

---

# 11. API and Service Contracts

Use authenticated route handlers or server actions. Validate all inputs with Zod and return consistent error shapes.

Suggested endpoints (the implementation may use route handlers or server actions as appropriate):

### Workspace and members

- `GET /api/workspaces/current`
- `POST /api/workspaces`
- `GET /api/workspaces/:workspaceId/teams`
- `POST /api/workspaces/:workspaceId/invitations`
- `PATCH /api/workspaces/:workspaceId/members/:memberId`

### Briefings and check-ins

- `GET /api/briefings?date=YYYY-MM-DD&audience=personal|team`
- `POST /api/briefings/generate`
- `GET /api/checkins?date=YYYY-MM-DD&teamId=...`
- `POST /api/checkins`
- `PATCH /api/checkins/:checkinId`

### Activity and sources

- `GET /api/activity?from=...&to=...&type=...&teamId=...&projectId=...`
- `POST /api/activity/manual`
- `POST /api/integrations/github/connect`
- `POST /api/webhooks/github`
- `POST /api/integrations/:integrationId/sync`
- `DELETE /api/integrations/:integrationId`

### Learning, goals, and memory

- `GET /api/library`
- `POST /api/library`
- `POST /api/library/:itemId/summarize`
- `GET /api/goals`
- `POST /api/goals`
- `PATCH /api/goals/:goalId`
- `POST /api/goals/:goalId/links`
- `GET /api/memory`
- `POST /api/memory`

### Echoes and recaps

- `POST /api/echoes/ask`
- `GET /api/echoes/conversations`
- `POST /api/recaps/generate`
- `GET /api/recaps/:recapId`
- `POST /api/recaps/:recapId/publish`
- `DELETE /api/recaps/:recapId/share`

These are logical contracts, not a requirement to expose every route in the hackathon MVP.

---

# 12. Integration and Event Processing

## 12.1 Connector architecture

Every connector should implement a common adapter contract:

- `authorize()`
- `refreshCredentials()`
- `fetchInitialData()`
- `fetchChanges(cursor)`
- `normalizeEvent(providerPayload)`
- `revoke()`

Provider-specific details stay inside the adapter. The rest of TrueZehn consumes normalized events.

## 12.2 GitHub first connector

For the first connector:

- Use GitHub OAuth or a GitHub App with the narrowest read permissions required.
- Start with repositories, pull requests, issues, reviews, and releases.
- Use webhooks for near-real-time changes where feasible, plus incremental reconciliation sync.
- Verify webhook signatures before accepting payloads.
- Persist provider event identifiers and hashes for idempotency.
- Retain source URLs so the user can open the canonical GitHub record.
- Display the connected account and selected repository scope.
- Provide a disconnect/revoke control and delete stored credentials securely.

Do not store more source content than is necessary to create useful summaries and links. Avoid presenting private repository details to people who do not have the relevant TrueZehn permissions.

## 12.3 Manual source capture

Manual capture is a first-class capability, not a fallback hidden in settings. Users can add:

- A work accomplishment.
- A project update.
- A blocker.
- A decision.
- A lesson learned.
- A reading item.
- A milestone.

Each manual record should have a source label such as “Added by [member]” and must be distinguishable from automatically imported events.

## 12.4 Deduplication and correction

- Use provider event ID plus integration ID as the primary dedupe key.
- Keep the source's original timestamp and TrueZehn's ingestion timestamp separately.
- Upsert mutable provider objects such as pull requests and issues.
- Do not treat an edited or reopened issue as a brand-new independent issue.
- Provide an admin way to re-run a sync after a failure.
- Preserve correction history for human-authored records where practical.

---

# 13. Visual Design System and Interface Direction

## 13.1 Overall visual direction

TrueZehn should feel like a **premium editorial workspace**: calm, focused, modern, and expressive when telling a story. It should look like a serious SaaS product with a distinctive editorial layer—not a generic AI dashboard or a template with dozens of glass cards.

Recommended direction: a dark-first, deep-ink workspace with layered charcoal/navy surfaces, precise typography, subtle borders, and one restrained accent color. Use glass effects selectively for overlays, command menus, or a contextual panel—not on every card. Offer a warm-light theme as an accessible alternative. The recap experience can use more expressive layouts while staying within the same design language.

## 13.2 Suggested palette

- App canvas: `#0D1420` — deep navy/charcoal background.
- Navigation: `#111B2A` — distinct but closely related sidebar surface.
- Main surface: `#172334` — primary cards and panels.
- Elevated surface: `#1D2B3E` — hover states, popovers, and selected panels.
- Primary text: `#EDF2F8`.
- Secondary text: `#9AA9BB`.
- Border: `#2A394D`.
- Accent indigo: `#8193FF` — primary action and selected state.
- Accent teal: `#43B8A8` — learning/positive progress sparingly.
- Warm amber: `#E3B15F` — attention and editorial highlight.
- Danger: `#E16C6C` — genuine blockers or critical states only.
- Optional light theme: warm canvas `#F6F7F8`, white surfaces, ink text, and the same semantic accent colours.

Do not use rainbow gradients, multiple competing accent colors, or colored cards for every section. Color should communicate meaning, not decorate everything. Maintain strong contrast in both themes.

## 13.3 Typography

- UI: Geist or Inter for clarity and consistency.
- Display/editorial moments: a restrained serif such as Instrument Serif or a compatible system serif for recap chapter titles only.
- Use a clear hierarchy: page title, section title, card title, supporting text, metadata.
- Avoid oversized dashboard headings and tiny low-contrast labels.

## 13.4 Components and visual rules

- Cards: white or neutral surfaces, 12–16 px radius, thin border, minimal shadow.
- Buttons: one clear primary action per section; secondary actions are outlined or text buttons.
- Inputs: visible labels, helper text, clear validation, and meaningful empty states.
- Status: text plus icon/color; never color alone.
- Tables: readable rows, sticky header only when useful, compact metadata.
- Charts: show one main comparison or trend per chart; avoid decorative gauges and meaningless donut charts.
- Icons: consistent Lucide stroke icons.
- Motion: subtle transitions and short reveal animations; respect reduced-motion preferences.
- Loading: skeletons shaped like the content, not a full-screen spinner for every action.
- Feedback: clear success/error messages and retry actions.

## 13.5 Dashboard composition rules

The Today screen should not contain every chart and every module. It is a curated front door. Dedicated pages hold full detail. On Today:

- One main briefing story.
- One compact “Needs attention” section.
- One concise “What moved” list.
- One focus/check-in area.
- One optional team pulse summary.

Everything else belongs in its own navigation destination. Keep the number of visible sections limited and let users expand details only when needed.

## 13.6 Recap visual language

The recap experience can be more theatrical than the operational dashboard:

- Full-screen chapters with strong editorial headlines.
- Large verified numbers with small “how this was counted” explanations.
- Timeline and comparison visuals where the evidence supports them.
- Distinct story cards that are shareable individually.
- A restrained color palette with a little more movement than the rest of the app.
- Clear “Back to TrueZehn” navigation and visible chapter progress.

Do not copy Spotify Wrapped’s exact layouts, colors, copy, or branding. Learn from its principles: personalization, a paced sequence, memorable milestones, and evidence receipts.

## 13.7 Responsive behaviour

- Desktop: full sidebar, wide content, optional contextual rail.
- Tablet: collapsible sidebar, two-column layouts become one column where needed.
- Mobile: single-column content, compact navigation drawer/bottom navigation, full-width actions, filter sheet, and touch-friendly recap chapters.
- Check-ins and reading capture must be comfortable on a phone.

---

# 14. Content, Tone, and Microcopy

TrueZehn’s voice is clear, thoughtful, warm, and grounded. Avoid exaggerated AI language and generic “supercharge productivity” claims.

**Good examples:**

- “Here’s what moved since your last briefing.”
- “This goal has not had a confirmed update in 12 days.”
- “This article may be relevant to the database performance goal.”
- “We found three records that support this answer.”
- “There isn’t enough recorded activity to build a reliable recap for this period yet.”

**Avoid:**

- “Your team crushed it!” when the data does not support it.
- “Alex is the least productive member.”
- “You learned 12 things” when TrueZehn only knows that 12 items were saved.
- “This goal is failing” when the system only sees that its status has not been updated.

Use precise language: “saved”, “completed”, “merged”, “published”, “reported”, “suggested”, and “verified” should mean different things.

---

# 15. Privacy, Security, and Trust Requirements

1. Authenticate private workspace access.
2. Keep database credentials, AI provider credentials, OAuth tokens, webhook secrets, and encryption keys server-side.
3. Enforce tenant and role permissions in server-side services.
4. Treat private check-ins, personal reflections, and private learning records as excluded from team views and team AI context unless explicitly shared.
5. Give users control over what enters a team recap.
6. Make public recap links opt-in, revocable, and read-only.
7. Avoid exposing personal data in source URLs, logs, AI traces, or error messages.
8. Verify webhook signatures and validate all external payloads.
9. Rate-limit AI endpoints, webhook endpoints, and public share routes.
10. Record important security and administrative actions in audit logs.
11. Provide data export and deletion in the product roadmap.
12. Document what data is imported, why it is used, who can see it, and how to disconnect a source.
13. Do not market the product as SOC 2 certified or compliant until the relevant independent audit and requirements have actually been completed.

---

# 16. Acceptance Criteria for the Hackathon Build

The following criteria are the release gate. The product is not ready for submission merely because the screens exist.

## 16.1 Product and usability

- A first-time judge can reach the sample workspace without asking the builder for setup instructions.
- Navigation is clear and each product area has its own page.
- No page dumps all product features onto one screen.
- The Today page makes the most important information clear within a few seconds.
- The app works at desktop and mobile widths.
- Every visible button, tab, filter, menu, and CTA performs its advertised action or is clearly disabled with an explanation.
- Empty, loading, error, and success states are designed.

## 16.2 Netlify Database proof

- Workspace, activity, check-ins, learning items, goals, memories, briefings, Echoes messages/citations, and recaps persist in Netlify Database.
- Refreshing the browser does not lose submitted records.
- Creating/updating a record changes the relevant lists and related views.
- The AI output is stored with evidence references.
- Demo data is seeded in the database, not hardcoded only in frontend components.
- Database migrations run successfully in the Netlify deployment workflow.

## 16.3 Netlify AI Gateway proof

- The Today briefing is generated from actual database records.
- A saved learning item can be summarized using AI Gateway.
- Echoes can answer a question from retrieved workspace records and include evidence links.
- A recap narrative is generated from deterministic metrics and selected evidence.
- There is a graceful failure state if AI Gateway is unavailable or rate-limited.
- No privileged key or AI call is exposed in the browser.

## 16.4 Evidence and trust

- Each generated briefing highlight can reveal at least one actual source record.
- Echoes answers cite records that exist and are visible to the user.
- Recap statistics can be explained and traced to included records.
- AI-generated interpretations are distinguishable from measured facts and human-authored text.
- Private data is excluded from team/public outputs.

## 16.5 Submission readiness

- The app is deployed on Netlify and accessible without payment.
- If authentication is required, test credentials are included in the submission.
- The selected theme is Track 2: Work tools or year in review.
- The submission identifies Netlify AI Gateway and Netlify Database as the featured primitives and explains their core roles.
- The app is stable and publicly usable through December 31, 2026.
- The last production deploy occurs before the deadline; no new production deploy is published after the deadline until winners are announced, unless Netlify requests a change.

---

# 17. Suggested Build Sequence

Build one complete vertical slice at a time. Do not create all the empty pages first and leave the product behaviour disconnected.

## Slice 1 — Application foundation

- Next.js App Router, TypeScript, Tailwind, shadcn/ui.
- Netlify project and first production deploy.
- Netlify Database setup with Drizzle.
- Auth and workspace membership.
- Seed a clearly labelled demo workspace.
- App shell and working navigation.

**Completion check:** A user can enter TrueZehn, switch workspace if applicable, and view data loaded from Netlify Database.

## Slice 2 — Work activity and Today

- Normalized activities and source labels.
- Activity list and detail drawer.
- Manual activity entry.
- Daily briefing retrieval and generation through AI Gateway.
- Evidence drawer and saved briefing history.

**Completion check:** Add an activity, regenerate the briefing, and see the new activity reflected with a traceable source.

## Slice 3 — Check-ins and goals

- Check-in template and response.
- Suggested activity attachments.
- Goal CRUD and status/progress history.
- Link an activity to a goal.

**Completion check:** Submit a check-in, connect an activity to a goal, and see the relationship in both places.

## Slice 4 — Learning and Memory

- Save a URL and manual note.
- AI summary and key ideas.
- Decision/lesson records with evidence.
- Link learning to a project or goal.

**Completion check:** Save an article, summarize it, edit the reflection, and connect it to a goal.

## Slice 5 — Echoes

- Permission-filtered retrieval service.
- AI Gateway answer generation.
- Citation storage and source panel.
- Empty-evidence and error handling.

**Completion check:** Ask a question with known answer in the demo data and verify every citation opens a relevant record.

## Slice 6 — Recap and sharing

- Deterministic recap metrics.
- Candidate highlight selection.
- AI-generated story chapters.
- Story presentation UI.
- Read-only public share link with revocation.

**Completion check:** Create a recap from the workspace data, verify the metrics, publish it, and open it in a separate/incognito browser.

## Slice 7 — Polish and submission hardening

- Responsive layouts, empty/error/loading states.
- Accessibility and keyboard navigation.
- Rate limits and safe AI context boundaries.
- Demo reset and judge credentials.
- Verify production environment variables and database migrations.
- Record a short demo walkthrough and prepare the submission description.

Do not spend the final day adding low-value integrations before the core journey has been validated end to end.

---

# 18. Suggested Demo Script for Judges

A strong 3–4 minute demo should tell one coherent story.

**Opening — 20 seconds**  
“Teams create work, learn from it, and make decisions every day, but that story gets fragmented across tools. TrueZehn connects the evidence and turns it into a daily briefing and a living memory.”

**Today — 35 seconds**  
Open the Northstar Studio demo workspace. Show the briefing narrative, one attention item, and the “View evidence” interaction. Open the source event so the judge can see the real record behind the summary.

**Check-in — 25 seconds**  
Open a check-in. Show suggested activity, add a blocker or focus item, and submit. Show that the response is saved and appears in team context with its visibility label.

**Learning-to-work connection — 35 seconds**  
Save or open a learning item. Generate its AI summary. Link it to a goal and show the connection in the goal detail page.

**Echoes — 35 seconds**  
Ask: “What influenced our database performance work?” Show a concise answer with the learning item, decision, and related activity as clickable sources.

**Year in Review — 50 seconds**  
Open the recap. Move through the chapters: what shipped, what the team learned, goals that moved, and defining moments. Open “How this was counted” on one statistic.

**Close — 15 seconds**  
“TrueZehn helps teams start each day with clarity and end the year with a story they can trust. Netlify Database stores the team’s living record; Netlify AI Gateway turns that record into useful, evidence-backed intelligence.”

---

# 19. Risks and Mitigations

| Risk | Why it matters | Mitigation |
|---|---|---|
| AI hallucination | False statements undermine trust | Evidence IDs, schema validation, fact/interpretation separation, source links |
| Activity overload | Too much noise makes the daily page unusable | Heuristic ranking, filters, compact summaries, separate Activity page |
| Low data density | Recaps feel empty | Demo workspace with coherent seeded history; show coverage limits for real sparse data |
| Integration complexity | OAuth/webhooks can consume the schedule | One deep connector first; manual capture remains first-class |
| Privacy mistakes | Personal content may leak into team summaries | Explicit visibility model and permission filtering before AI retrieval |
| AI credit exhaustion | AI features may stop working during the judging window | Request quotas, caching, short prompts, fallback states, monitor Netlify usage |
| Database migration failure | New schema can break the deployed app | Small backwards-compatible migrations and deploy-preview validation |
| Feature sprawl | Many modules become shallow or disconnected | Complete vertical slices; P0 boundaries; defer platform/enterprise work |
| Recap vanity metrics | Counts can misrepresent team value | Explain every metric and avoid ranking individual productivity |

---

# 20. Competitive Inspiration and Product Lessons

TrueZehn should learn from existing products without copying their interface or positioning.

## Range — asynchronous check-ins and team context

Range organizes a team workspace around Home, Check-ins, Goals, Meetings, and Team Directory. Its check-ins are shared asynchronously and support daily/weekly progress communication. TrueZehn should borrow the low-friction check-in pattern and the separation between Home, check-ins, goals, and team profiles. It should go further by automatically connecting those updates to source activity, learning, decisions, and recaps.

- Product: https://www.range.co/
- Check-ins: https://www.range.co/help/article/what-are-check-ins
- Navigation: https://www.range.co/help/article/how-to-use-range

## Geekbot — low-friction async standups

Geekbot focuses on asynchronous standups inside Slack and Microsoft Teams, with reporting history and blocker detection. TrueZehn should adopt the short, repeatable check-in and timezone-aware workflow, but not require the team to answer repetitive questions when their work systems already provide useful evidence.

- Product: https://geekbot.com/standups/

## Linear Pulse and Project Updates — high-signal project feeds

Linear Pulse offers a feed of project and initiative updates, with “For me”, “Popular”, and “Recent” views and daily/weekly summaries. Linear also structures project updates around status, context, challenges, and next steps. TrueZehn should adopt focused feed views, subscriptions, and clear status/context summaries while including learning, decisions, and cross-tool evidence.

- Pulse: https://linear.app/docs/pulse
- Project and initiative updates: https://linear.app/docs/initiative-and-project-updates

## Readwise Reader — capture and revisit learning

Readwise Reader brings articles, newsletters, EPUBs, PDFs, videos, and other reading material into one library, with highlights, annotations, browser extension, share sheet, and imports. TrueZehn should borrow the easy capture, reading status, highlights, and reflection patterns. Its additional value is to connect the learning item to projects, goals, decisions, and outcomes.

- Reader: https://docs.readwise.io/reader

## Notion AI Connectors — answers with source citations

Notion AI Connectors let questions draw on connected external apps and provide citations to sources. TrueZehn should adopt source-backed answers and clear permissions. It should specialize in work history and learning-to-outcome relationships rather than becoming a general-purpose document workspace.

- AI Connectors: https://www.notion.com/help/notion-ai-connectors

## GitHub Wrapped / GitShine — developer year-in-review

GitShine turns GitHub activity into a story using contributions, streaks, languages, repositories, comparisons, and shareable cards. TrueZehn should borrow the personal story format and social sharing, but avoid reducing the year to commits and streaks. Include shipped outcomes, project context, goals, learning, decisions, and lessons.

- GitHub Wrapped: https://gitshine.com/wrapped

## Spotify Wrapped — narrative pacing and meaningful moments

Spotify’s recap experience demonstrates how to make a data report feel like a personal story. Spotify Engineering has described selecting “remarkable days” with heuristics and then generating narratives grounded in actual listening history. TrueZehn should use the same broad architecture principle: deterministic selection of meaningful moments first, careful AI narration second, and source receipts throughout.

- Spotify Wrapped methodology: https://engineering.atspotify.com/2026/3/inside-the-archive-2025-wrapped
- 2026 Wrapped explanation: https://newsroom.spotify.com/2026-12-02/wrapped-explained-listening-receipts/

---

# 21. Definition of Done

TrueZehn is ready for the hackathon submission when all of the following are true:

- The public app clearly fits Track 2.
- A judge can enter without installing anything or connecting a personal account.
- The first screen is polished and immediately useful.
- The main journey works from Today → Activity → Learning → Goal/Memory → Echoes → Recap.
- Netlify Database is visibly and substantively used as the persistent product database.
- Netlify AI Gateway is visibly and substantively used for the briefing, learning summary, Echoes, and/or recap narrative.
- AI claims are evidence-backed and source links work.
- The app does not expose private keys or private sample content.
- The layout is responsive and does not dump all functions onto one page.
- All visible controls work.
- Demo data is clearly labelled and internally coherent.
- The deployed app is free and publicly accessible for the period required by the rules.
- The submission explains the use of both Netlify primitives and includes test credentials if login is required.
- The final production deploy is made before the Track 2 cutoff.

**Final product direction:** TrueZehn should be remembered as the app that makes a team’s work legible—not because it displays more metrics, but because it connects the evidence, knowledge, decisions, goals, and outcomes into one story people can act on every morning and revisit at the end of the year.
