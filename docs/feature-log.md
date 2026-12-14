# TrueZehn feature log

Running list of every user-facing feature and how to use it, updated after each task. It is the
source for the README, the landing pages, and the full user docs (final docs task). Each entry
says where the feature lives, who can use it, and how.

## Accounts and instance (Task 4, 5)

- **Register** at `/register`: username, display name, optional email, password (10+ characters).
  No email verification. Sign-ups are capped (default 2 a day, 15 in total); an invite link skips
  the daily cap, never the total.
- **Sign in** at `/sign-in` with username or email. 5 wrong passwords lock the account for 15
  minutes.
- **Owner setup** at `/setup`: the person holding `INSTANCE_SETUP_TOKEN` claims the instance once
  and becomes the owner. The page disappears after that.
- **Account** (`/account`): change name, add an optional email, change password, sign out other
  sessions.
- **Password reset links** (Admin → Password reset links, owner only): enter a username, copy the
  one-time link (24 hours), send it privately. Using it signs the person out everywhere and clears
  any lockout. Earlier links for that person stop working.
- **Admin** (`/admin`, owner only): Platform health checks, public sign-up limits, low-power mode
  (closes sign-ups, pauses AI for everyone but the owner), Usage & limits (AI), Integration apps,
  reset links.

## Workspaces, onboarding, teams, people (Task 4, 5, 10)

- **Create a workspace** from `/app` (name, time zone). You become its owner.
- **Onboarding** (`/w/<ws>/onboarding`): Workspace settings (admins) → Team (create or join an
  open team) → Your role (tailors defaults only) → About you (time zone, working hours) → Done
  (opens the Morning Brief). Every step can be skipped and resumed from Home.
- **Five roles**: Owner (everything), Admin (settings, members, teams, invites), Team lead (create
  teams, manage teams they lead, invite members), Member (use every module, join open teams),
  Read-only (view shared work only). Shown in Settings → Members and roles.
- **Invite links** (Settings → Invites, team leads and up): pick role, optional team, expiry
  (1/7/30 days) and uses (1/5/25). The link is shown once. Turn a link off any time. Email invites
  show "Not configured" until email is set up.
- **Joining**: open the link, create an account (or sign in), click Join workspace. You land in
  onboarding and are already on the invite's team.
- **Members and roles** (Settings): searchable, sortable table; owners and admins change roles,
  turn access off and on, or remove people. Nobody changes their own role; the last owner can't be
  removed. Every change is in the Audit log.
- **Audit log** (Settings, admins): sensitive changes, newest first, paged.
- **Teams & People** (`/w/<ws>/people`): nested teams (up to 4 levels), open or private. Private
  teams are invisible to non-members below admin, including on profiles and direct URLs. People
  directory with local times. **Org chart** from the manager each person sets.
- **Team page**: members with local time, join/leave (open teams), add people and set leads
  (leads and admins), sub-teams, Focus this week (shared plans), What shipped, Decisions, Open
  blockers, team settings (name, description, visibility, parent) and delete.
- **Member profile**: photo, title, bio, local time and working hours ("Working hours now"),
  manager, teams you can see, **Shared work** (never private items, not even your own).
- **Your profile** (Settings → Your profile): photo (PNG/JPEG/WebP/GIF up to 1 MB), title, bio,
  time zone, language, working hours and days, manager, **Time off**, Leave workspace.
- **Workspace settings** (admins): name (address stays the same), time zone, week start, date
  format, **Holidays** (nobody is expected to check in).
- **Jump menu** (Ctrl/Cmd+K): modules, people, teams, projects, Log work, switch workspace,
  theme, account, admin, sign out.

## Activity and projects (Task 7, 10)

- **Log work** (top bar, jump menu, brief): kind (Shipped, Progress, Decision, Blocker with "waiting
  on", Plan, Action item with owner and due date), summary, details, team, who can see it (only
  me / my team / everyone), project (or start a new one), link, "follows up on". A double submit
  saves once.
- **Activity** (`/w/<ws>/activity`): views All / Mine / My teams; filters for dates, team, person,
  project, category, and under More filters source, automated or human, agent or human. Filters
  live in the address (shareable, survive going into a record and back). **Saved views** keep
  filters by name. Timeline grouped by day, Details drawer with the full record and links, Older
  activity paging.
- **Projects** (`/w/<ws>/projects`): list with counts of work you can see; project page with
  shipped, decisions, open blockers and recent work; creator, team lead or admin can rename or
  archive.

## Morning Brief (Task 7, 8)

- **Where**: `/w/<ws>/today` (sidebar: Morning Brief). Finishing onboarding opens it.
- **Layers**: headline and up to 3 key points (AI-written when available, with an Evidence button
  on each point), then Your attention (blockers waiting on you, open team blockers), What moved
  (since the start of your previous working day; on Monday that covers Friday), What's next
  (teammates' plans), Action items (overdue first), Your focus (up to 7, only you see it), Team
  pulse (team totals only, never per person).
- **Why am I seeing this?** on every item opens the record and the ranking reason. Mark reviewed
  (moves down) or Hide from my brief (with an optional private reason). Blockers and actions can
  be marked done from the drawer.
- **AI**: written through Netlify AI Gateway from records you can see; private records never go
  to AI; every point must cite evidence or the summary falls back to the rules-based one, which
  says why. **Regenerate** makes no AI call when nothing changed. Labelled "AI-written" with
  model and time.
- **For me / team** toggle, **Earlier briefs** (saved daily, unchanged), **Since you were away**
  (after 2+ unopened working days), **New** markers, **60-second mode** (J/K or arrows, Done for
  today), **Listen** (browser speech, voice picker, no external calls).
- **Cost controls** (Admin → Usage & limits): AI calls per person per day (default 30), monthly AI
  budget in credits (default 60, estimated at 180 credits per USD), month-to-date usage, blocked /
  failed / rejected counts.

## Check-ins (Task 9)

- **Your check-in** (`/w/<ws>/check-ins`): follow up on your last plan (Done / Carry over / Drop),
  what you got done (Draft from my work, Dictate), attach your logged work, plan for today (one
  per line), up to 5 blockers with "waiting on", team questions, something learned, **private
  reflection and energy** (only you, never leads, admins or AI), team and visibility. Editable
  until the end of your day. Not working today, Remind me in 2 hours, your last 14 check-ins.
- **Routing**: blockers go to the top of the brief of the person they wait on; plans go to
  teammates' What's next; progress goes to What moved.
- **Team view** (`/w/<ws>/check-ins/team`): each person's check-in as written, state per person
  (checked in, not yet, past due, on leave, holiday, not working), blockers grouped, day by day,
  **Team highlights** (AI, each point links to its check-ins).
- **Team leads**: up to 5 custom questions; check-in days and due time. Holidays and time off are
  skipped automatically.

## Integrations: GitHub (Task 11)

- **Owner, once**: Admin → Integration apps → Create the GitHub App. GitHub opens pre-filled
  (read-only: pull requests, issues, contents, metadata; webhooks to this site). Click Create on
  GitHub. Credentials are stored encrypted. Create it from the production address.
- **Workspace admin**: Integrations → Connect GitHub → choose account and repositories → back to
  TrueZehn. The last 12 months import in the background; new work arrives within about 2 minutes.
- **What's imported**: opened and merged pull requests, closed issues, published releases (bots,
  drafts and "not planned" issues skipped).
- **Member mapping**: match GitHub accounts to people; their existing GitHub work moves to them.
  Unmapped work shows under a labelled "GitHub" agent member.
- **Team for GitHub work**: private-repo work is then visible only to that team.
- **Sync now** (every 5 minutes at most), sync history, Change repositories, Disconnect (history
  stays). Webhooks never wake the database: they're verified, buffered in Blobs, and flushed in
  batches.

## Agent teammates (Task 12)

- **Settings → Agents**: create an agent (name, description, Member or Read-only). Agents can't
  sign in on the web and never get their creator's permissions. Their work is labelled Agent.
- **Tokens**: the creator or an admin issues a token (scopes: check-ins, activity; 7/30/90 days;
  up to 5 active). Shown once; only a hash is stored. Revoke, turn the agent off (tokens stop at
  once), or delete it (past work stays).
- **Agents act like teammates**: add an agent to a team on the team page and it can post there.
  Its blockers, plans and progress go into Morning Briefs exactly like a person's, and its
  check-in shows beside people's in the team view.
- **API**: `POST /api/v1/agent/checkins` and `/api/v1/agent/activities` with
  `Authorization: Bearer tzat_…`. Buffered by default (no database call, appears within about a
  minute); `?immediate=true` writes straight away. Activity needs a stable `id`, so retries are
  safe. Unknown fields are rejected. Examples are on the Agents page.
- **Build agent script**: `node scripts/agent-checkin.mjs --progress "…" --plan "…" [--team core]
  [--shipped "…" --id …]` with `TRUEZEHN_URL` and `TRUEZEHN_AGENT_TOKEN`.

## Platform and privacy (all tasks)

- Netlify Database (Postgres), Blobs, Async Workloads, AI Gateway, all on the Free plan.
- Public pages make no database calls. Webhook and agent paths buffer in Blobs.
- Every workspace query is scoped by membership; composite keys stop cross-workspace links.
- Accessibility: WCAG 2.2 AA checks on every journey; keyboard-first navigation.

## Notifications (Task 13)

- **Bell** (top bar): unread count (refreshes as you move between pages; never polls in the
  background), latest notifications, click one to open the record it's about (marks it read),
  links to all notifications and preferences.
- **Notification centre** (`/w/<ws>/notifications`, also in the jump menu): every notification
  with category, time, read state, and per-channel delivery status ("arrived quietly (quiet
  hours)", "Email: Not sent (Channel not configured)"). Filter by category or unread only, mark
  one or all read, mark unread, Older paging.
- **What notifies you today**: a blocker that waits on you; an action item assigned to you; a
  decision recorded in your team; an agent shipping in your team; being added to a team; your role
  changing; (admins) an integration failing to sync. You're never notified about records you can't
  see, and never about your own actions. Repeats are deduplicated.
- **Preferences** (Settings → Notifications): per category (Needs you, Team work, People and
  teams, Integrations) choose channels (In TrueZehn, Browser push, Email, Microsoft Teams, Slack;
  unconfigured channels say so) and timing (right away or daily digest). Turning off "In
  TrueZehn" turns the category off. Quiet hours (overnight ranges work), only interrupt on working
  days, mute teams.
- **Focus mode and snooze** (Settings → Notifications): hold interruptions for 1, 2 or 4 hours or
  until tomorrow; notifications still collect in the centre.
- **Record page** (`/w/<ws>/activity/<id>`): every activity has its own page (notification deep
  links land here); records you can't see answer like missing pages.

## Morning routine and schedules (Task 14)

- **Settings → Morning routine** (also an onboarding step, "Your morning routine"): your time
  zone; Morning Brief on/off, time (15-minute steps) and days (pick one day for a weekly brief);
  check-in reminder on/off, time and days; weekly planning reminder (on the workspace's week-start
  day). **Send me a test brief now** writes a brief and notifies you straight away. **Delivery
  history** shows your last 20 scheduled runs (Sent / Skipped with the reason / Failed).
- **What happens at your brief time**: TrueZehn writes your Morning Brief (AI when available) and
  sends "Your Morning Brief is ready". If you haven't opened it 3 hours later, one reminder: "Your
  Morning Brief is waiting". Opening the brief or 60-second mode's "Done for today" cancels it.
- **Check-in reminder**: only if you haven't checked in; skipped when you're on leave, on a
  holiday, marked not working, or snoozed.
- **Skips**: leave and holidays skip briefs and reminders; disabled accounts and agents never get
  deliveries. Daylight-saving changes are handled (your 08:00 stays 08:00).
- **Workspace defaults** (Settings → Workspace → Default morning routine, admins): default brief
  time and days and planning time for people who haven't chosen their own. Saving defaults never
  overwrites anyone's personal routine. Team leads' check-in schedules update their team's default
  reminders.
- **Notification category** "Briefs and reminders" in Settings → Notifications controls these.

## Browser push (Task 15)

- **Owner, once**: Admin → Integration apps → **Turn on browser push**. Creates this instance's
  push keys (VAPID), stored encrypted; free, no third-party account. **Regenerate keys** (every
  device must turn push on again) or **Turn off**.
- **Each person, per device**: Settings → Notifications → Browser push. A short explanation comes
  first; nothing asks the browser for permission until you click **Allow notifications on this
  device**. Devices are listed with last delivery or last error; remove any. **Send a test push**.
  On iPhone/iPad, add TrueZehn to the Home Screen first. TrueZehn can be installed as an app (web
  app manifest).
- **What gets pushed**: whatever your notification preferences send to "Browser push" (by
  default: Needs you, Integrations, Briefs and reminders). Quiet hours, focus mode, snooze and
  non-working days hold pushes; they still appear in the centre. Clicking a push opens the record.
- **Reliability**: when the browser reports a device is gone (404/410), it's removed; after 5
  failures in a row it's removed too. Each notification's push delivery shows Delivered / Failed /
  Not sent with the reason in the notification centre.
## Email, Slack and Microsoft Teams (Task 16)
- **Email (owner, once)**: Admin → Integration apps → Email (Resend). Create a free Resend
  account (3,000 emails a month, 100 a day), verify a sending subdomain (for example
  `mail.theatomicshift.com`), create a Sending-access API key, paste it with the sender
  (`TrueZehn <notifications@mail.example.com>`), save, and **Send test email**. The key is stored
  encrypted. **Turn off email** stops all email.
- **Verify your email (everyone)**: Account → Email verification → **Send code**, then enter the
  6-digit code (15 minutes, 5 tries). Nothing is emailed to an unverified address; changing your
  email means verifying again.
- **Forgot password**: sign-in page → **Forgot your password?** Enter your username; if the account
  has a verified email, a one-time link arrives (valid 60 minutes, one per 10 minutes). The page
  answers the same either way, so it never reveals who has an account. Otherwise the owner still
  issues reset links in Admin.
- **Email invites**: Settings → Invites. After creating a link, **Or email it to** sends it.
- **Slack (owner, once)**: Admin → Integration apps → **Create the Slack app** opens Slack with the
  app pre-filled from a manifest (posts messages and DMs, reads member names, lets each workspace
  pick a channel). Paste the Client ID and Client Secret back. Turn on public distribution in Slack
  to let other Slack workspaces install it.
- **Slack (workspace admin)**: Integrations → Slack → **Add to Slack**, pick the channel, Allow.
  Choose what is posted (Decisions, Shipped work); only workspace-visible records are ever posted.
  **Post a test**, **Reconnect or change channel**, **Disconnect** (revokes the token).
- **Slack DMs (everyone)**: Settings → Notifications → Email, Slack and Teams → Slack. Paste your
  Slack member ID (Slack: your photo → Profile → ⋮ → Copy member ID); TrueZehn checks it belongs to
  the connected Slack workspace. **Send a test**.
- **Microsoft Teams channel (workspace admin)**: in Teams, channel → ⋯ → Workflows → "Post to a
  channel when a webhook request is received"; paste the URL on Integrations → Microsoft Teams. A
  test card is posted before it's saved. No Microsoft app registration.
- **Teams chat (everyone)**: Workflows → "Send webhook alerts to a chat"; paste the URL in Settings →
  Notifications → Microsoft Teams.
- **Choosing channels**: tick Email, Slack or Microsoft Teams per category in the preferences
  table. Channels you haven't set up say Not configured; your choice is kept and starts working
  once you connect.
- **Morning Brief by email, Slack or Teams**: "Your Morning Brief is ready" carries the headline and
  the top 3 key points, with a button to open the brief.
- **Daily digest**: categories set to Daily digest (and anything held by quiet hours, focus or
  snooze) are sent once a day as one message per channel.
- **Reliability**: each message is tried straight away; if the service is busy it retries after 1,
  5 and 30 minutes, then gives up. If a Teams workflow is deleted, Slack is uninstalled, or the
  Slack account is gone, the channel shows **Needs attention** with the reason, and nothing more is
  sent until it's reconnected.
- **Delivery problems (admins)**: Settings → Delivery problems lists failed, given-up and retrying
  messages from the last 30 days with the reason, and **Retry now**.
## Goal Journals (Task 17)
- **Where**: Goal Journals in the sidebar (`/w/<ws>/goals`), the jump menu (Goals group), the
  "Add a goal" onboarding step, and "Your goals" on the Morning Brief.
- **List**: My goals (owned, contributing, following) · My teams · All I can see. Grouped by status,
  or **Tree view** (objectives → key results, up to 3 levels). **Show archived**.
- **Create** (**New goal**): a Goal or an Objective (OKR); owner; team; who can see it (team and
  stakeholder teams, everyone, or only the owner and you); how progress is measured (set in each
  update, a number moving to a target such as "10 → 2 days", or the average of its key results);
  update reminders (weekly, every 2 weeks, monthly, none); start and due dates. On an objective,
  **Add key result** nests under it (3 levels max; a child is never more visible than its parent).
- **Updates** (the journal): Markdown (bold, italic, lists, links, quotes, code), **Add image** or
  paste/drop an image, pasting a bare link turns it into a Markdown link, **Preview**; status,
  progress or current value, confidence 1–10. Publishing notifies the owner, contributors,
  followers and stakeholder teams (only people who can see the goal) and moves the next due date.
- **Goal page**: progress with "How this is counted", status, suggested risk ("Looks at risk":
  behind an even pace, low confidence, overdue update, past due date; the owner's status is never
  changed for them), evidence gap note (private to the owner and managers: progress rose with no
  linked work), Updates, Linked work, Decision log tabs, progress history chart, confidence trail,
  key results, milestones (add, tick, delete), contributors, followers, stakeholder teams,
  **Follow**/**Unfollow**, **Edit**, **Archive**/**Restore**.
- **Linking work**: on a goal's Linked work tab pick recent work, or on any Activity page use
  **Link to a goal**. The activity page lists the goals it supports.
- **Who can do what**: anyone who can post can create goals; owner, creator, a lead of the goal's
  team, or an admin can edit, archive, add key results, milestones, contributors and stakeholder
  teams; contributors can post updates and link work; read-only members only view and follow.
- **Reminders**: "Update due" notifications to the owner from the daily maintenance run (category
  Briefs and reminders), plus "You own a new goal" and "You're a contributor" (People and teams)
  and goal updates (Team work). All follow notification preferences and channels.
## Goal Journals AI (Task 18)
- **Draft with AI** (goal page → Post an update): writes an editable Markdown draft from the goal's
  previous updates, linked work and milestones, with suggested status, confidence and (for
  percentage goals) progress. Linked work is cited as links. It's labelled AI-written; nothing is
  published until you click Publish, and the update is marked "Drafted with AI". If AI isn't
  available, over quota, or the answer fails the evidence check, the draft lists the linked work
  since the last update and the next milestone instead.
- **Story tab**: **Write the story with AI** / **Regenerate story** writes a headline and short
  paragraphs about how the goal moved, oldest first. Every paragraph shows its evidence (updates,
  milestones, linked work you can see). An unchanged journal makes no AI call. "From the journal"
  shows a rules-based summary (updates, progress change, confidence change, linked work,
  milestones) when there's no story yet or the journal has changed.
- **Suggested links** (Linked work tab → **Suggest links**): AI picks recent work (last 60 days)
  that looks related, with a reason; without AI, items sharing meaningful words with the goal.
  Each suggestion waits for **Confirm** or **Dismiss**. Nothing is linked automatically; dismissed
  or unlinked items aren't suggested again.
- **Privacy**: AI only sees records that everyone who can see the goal may see (never private
  records; team-only work only for team goals of that team). The model gets short references, not
  database IDs, and any reference it invents rejects the answer.
## Learning Library (Task 19)
- **Where**: Library in the sidebar (`/w/<ws>/library`), the "Capture something learned"
  onboarding step, "Continue reading" on the Morning Brief, and the goal page's "What we learned" tab.
- **Save to library**: **Link** (TrueZehn reads the page: title, site, author, readable text;
  links to PDFs are read too), **Quick note**, **Book or course** (book, course, video, podcast,
  paper, newsletter, documentation, article by hand), **PDF** upload (up to 5 MB, text extracted).
  Each item has topics, status (Inbox, Reading, Completed), who can see it (only me by default,
  my team, or everyone), team and project.
- **Safety**: links to private or local addresses (internal networks, cloud metadata, localhost)
  are refused; every redirect is checked again; pages over 2 MB or slower than 10 seconds are
  saved as links without text, with the reason shown.
- **Views**: Inbox, Reading, Completed, Highlights (all yours), Notes, Team Library (items others
  shared with your team or workspace; private items never appear). Search titles, notes and
  summaries; filter by type and topic; click a #topic.
- **Reader**: clean text; select a passage and **Save highlight** (with an optional note), or paste
  a passage. **Start reading**, **Mark completed**, **Back to Inbox**, **Open original**,
  **Open PDF** (served only to people who can see the item).
- **Summary and key ideas**: **Summarise with AI** writes 2–4 sentences and 3–5 key ideas, each
  backed by a quote from the text (any quote not in the text rejects the answer). Labelled
  AI-written; **Edit summary** to change it (then labelled "Edited"). Private items are only sent
  to AI when the owner clicks. Without AI, the opening sentences become the summary.
- **Reflections**: private by default; on shared items, tick "Share with people who can see this
  item". Edit or delete your own.
- **Goals**: link an item to a goal from the item page or the goal's "What we learned" tab. A
  private item must be shared before linking it to a shared goal.
- **Reading goal** (optional, only you see it): N items per week or month, progress this period,
  and optional streaks that never reset your best and don't break while the current period runs.
- **Notifications**: "A teammate shared to the library" for the item's team (Team work).
## Capture from anywhere (Task 20)
- **Where**: Library → **Capture and import** (`/w/<ws>/library/capture`).
- **Bookmarklet**: drag "Save to TrueZehn" to the bookmarks bar; clicking it on any page opens a
  small TrueZehn window (`/save`) with the link, title and selected text filled in. Asks you to
  sign in first if needed; with several workspaces, asks which one.
- **Share from Android**: install TrueZehn as an app (Chrome/Edge → Install app), then Share → TrueZehn
  from any app. Links inside shared text are found automatically. iPhone: use the bookmarklet in Safari.
- **Browser extension** (Chrome, Edge, Firefox): **Download the extension (.zip)**, load it
  (Chrome/Edge: Developer mode → Load unpacked; Firefox: about:debugging → Load Temporary Add-on),
  click its icon, enter your TrueZehn address and a **capture token**, Connect. Then one click
  saves the current page with your selection as a note, optional topics, private or shared with the
  workspace. It asks for permission to reach your TrueZehn site only and reads a page only when
  you click.
- **Capture tokens**: create (named, shown once, valid a year, up to 5), see last used, **Revoke**.
  They can only save to your own Library; agent tokens can't be used, and disabled accounts are refused.
- **Import a file** (up to 2 MB, 500 links): browser bookmarks HTML export (folders become topics),
  Pocket / Instapaper / Raindrop CSV or any CSV with a URL column (tags, notes; archived items
  arrive Completed), OPML feed lists (pick feeds to import). Links you already saved are skipped;
  private or local addresses are dropped. Everything arrives private in your Inbox.
- **RSS and Atom**: paste a feed URL to import its newest 20 posts now. No background polling.
- **API**: `POST /api/v1/library` with `Authorization: Bearer tzct_…` and JSON
  `{ url, title?, notes?, topics?, visibility?: "private" | "workspace" }`.
## Memory (Task 21)
- **Where**: Memory in the sidebar (`/w/<ws>/memory`), **Save as memory** on every Activity record,
  Library item and goal (goal: "Record a decision" in the Decision log tab).
- **Nothing is automatic**: a record becomes memory only when someone saves it. Logging a
  Decision as work does not create one.
- **Kinds and templates**: Decision (context, decision, alternatives, rationale, consequences,
  decided on, review on, owner), Lesson (situation, what happened, what we learned, what changes),
  Process (when to use it, steps), Context (details). Each has a title, team, who can see it (team,
  everyone, only me), project and topics.
- **Evidence**: tick recent work, goals and Library items when saving, or **Add evidence** later.
  Readers only see evidence they're allowed to see; "N more records aren't visible to you" says
  when some is hidden.
- **Search**: full-text search across titles and every template field (stemmed: "columns" finds
  "column"), with highlighted matches; filter by kind, project, topic and status (Current,
  Replaced, Archived, All); group by project, topic or month.
- **Replace with a new version** (supersedes): the old record stays, marked "Replaced", with a link
  forward; the new one shows the history, oldest first. It must be shared at least as widely as
  the old one. **Edit** fixes wording; **Archive**/**Restore**.
- **Relationships**: the supersedes history and other memories that share evidence.
- **Goal Decision log**: recorded decisions citing the goal, plus Decision work linked to it.
- **Notifications**: team decisions and lessons notify the team (Team work).
- **Activity feed**: titles now open the record's page.
## Search and Ask Zehn (Task 22)
- **Search** (`/w/<ws>/search`, in the sidebar and jump menu): full-text search across work,
  check-ins (progress, plan and learning only; never reflections or energy), goals and goal
  updates, the Library and Memory. Word forms match ("invoices" finds "invoice"). Filter by kind.
  Only records you can see are searched.
- **Ask Zehn** (`/w/<ws>/ask`): ask in plain English; follow-ups keep the conversation. Suggestion
  chips to start. **Filters**: date range, look in (work, decisions and memory, check-ins, goals,
  Library, Memory), team, project, people or agents.
- **How an answer is made**: the question becomes search filters (AI may only produce filters:
  words, dates, kinds, a team or project name you can see; simple questions skip this step), then
  permission-filtered search plus linked records (goal ↔ work and Library, memory evidence). The
  sources appear first; the answer streams in, citing sources inline as numbered chips that open
  the record.
- **Honesty**: every citation must match a source, or the answer is flagged "Partly unverified".
  If nothing relevant is found, Zehn says so ("Not enough evidence") instead of guessing. Each
  answer ends with a coverage note: what was searched, the time range, and the dates of the
  sources. Without AI (unavailable or over quota) you get the best-matching records instead.
- **History** (only you see your questions), **Save answer**, **Saved answers**, and **Save as
  memory** (opens the Memory form with the answer and its cited records as evidence, to review
  before saving). Old answers re-check citations: a record you can no longer see shows as
  unavailable.
## Standing Questions (Task 23)
- **Where**: Standing Questions (`/w/<ws>/questions`, sidebar and jump menu), "Ask this regularly"
  under any Ask Zehn answer, and "Standing answers" on the Morning Brief.
- **Create**: a question, where to look (everything, work, decisions and memory, check-ins, goals,
  learning), team and project, and when: on chosen days at a 15-minute slot in your time zone, or
  **before my weekly 1:1** (day, time, and 30 min / 1 h / 2 h / the day before). **Presets**:
  Blockers in my team, What shipped this week, Decisions this week, Goals at risk, What we
  learned, Before my 1:1. Option: show the latest answer in my Morning Brief. Pause any time.
- **Sharing**: only me, the team, or the workspace may subscribe. Every subscriber gets their own
  answer, built only from what they can see when it's delivered; someone who left the team stops
  getting it. Subscribers who see exactly the same records share one AI call (charged to the
  question's owner).
- **Answers**: cited like Ask Zehn, stored per subscriber, newest first, each with what changed
  since the previous answer ("2 new records, 1 no longer relevant" and links to the new ones).
  **Answer now** delivers to you immediately. Without AI, the newest matching records are listed.
- **Delivery**: a "Briefs and reminders" notification (so it follows your channels: in TrueZehn,
  push, email, Slack or Teams), sent only when there's something new. Scheduled with one delayed
  event per question (no polling); the daily maintenance run re-queues anything missed.
## Team knowledge (Task 24)
- **Worth knowing** (Morning Brief): heads-ups spotted in records you can see, each with its
  evidence links and a dismiss button (dismissed ones never return):
  - your recent work matches an existing memory or shared Library item ("there's a recorded
    decision about this");
  - a teammate logged similar work this week;
  - a blocker has been waiting on you, or your own blocker has been open, for 3+ days;
  - one of your plans looks likely to hit someone's open blocker.
  New heads-ups are rewritten in friendlier words by AI after the page loads (kept only if they
  keep the record titles); otherwise the plain text shows.
- **Team knowledge** (`/w/<ws>/knowledge`, sidebar and jump menu):
  - **Start here**: a welcome pack per team (members only) or for the workspace: goals that matter
    now, decisions to know, how we work (processes, context, lessons), recently shipped, worth
    reading, who to ask. Built only from records everyone in that scope can see (never private).
    **Write the welcome with AI** adds a short cited intro; unchanged packs make no AI call.
  - **Blocker radar**: open blockers you can see, oldest first, bucketed under 2 days / 2–5 days /
    over 5 days, with who's waiting on whom, and a note when several people wait on one person (a
    prompt to help, not a score).
  - **Expertise map**: opt-in only. Join with topics people can ask you about; topics from Library
    items and memories you've shared are added. Leave any time. Private items never count.
## Recaps and contribution record (Task 25)
- **Where**: Recaps in the sidebar (`/w/<ws>/recaps`): history, **New recap**, **Contribution record**.
- **Builder**: period (today, this week, month, quarter, year to date, this year, or custom up to
  400 days), about (a person, team, project, or the whole workspace) and who can see it (only me,
  a team I'm on, everyone). **Preview the numbers** shows what it will use, without saving.
- **Counting**: only records the whole chosen audience can see; never anyone's private records;
  check-in reflections and energy never counted. Numbers: things shipped, decisions, blockers
  cleared, goal updates, goals reached, things learned, memories recorded, check-ins, and for
  teams and the workspace "people active" (a total, never a ranking). Each shows the previous
  period, **How this was counted**, and the records behind it.
- **The story**: AI chapters that must cite the moments and may only use numbers that were
  measured; otherwise chapters list what happened. AI text is labelled "AI interpretation",
  separate from numbers and from your **reflection** (yours, editable). **Regenerate** skips the
  AI when nothing changed. Too little activity → "Not enough happened" and no story.
- **Moments** timeline with links; **Markdown** export of any recap.
- **Contribution record**: your own evidence-backed record (default year to date; "This year" is
  your personal year in review), private, exportable as Markdown.
- **Weekly recap**: turn on in Settings → Morning routine ("Weekly recap of my work"); a private
  recap of the week arrives as "Your weekly recap is ready" (off by default: each one is an AI call).

## Recap stories, sharing and exports (Task 26)
- **Story mode**: **Play story** on any recap opens it full screen: a cover, the numbers (four to a
  slide), one slide per chapter, the moments, your reflection, and an ending. Progress bar (each
  segment jumps to its slide), **Chapters** list, Previous/Next buttons, arrow keys, Page Up/Down,
  Space, Home/End, swipe on phones, Esc to close. **Reduce motion** turns the slide animation off;
  it starts off if your device asks for reduced motion. Screen readers hear "Slide 3 of 8: …".
- **Scroll mode**: the normal recap page (and a **Scroll mode** button inside the story).
- **Compare**: pick any two recaps you can see (`/w/<ws>/recaps/compare`, or **Compare** on a
  recap) to see each measure side by side with the change. A warning appears when the two count
  different things (different audience or subject).
- **Share link**: on your own recap, **Create share link** (asks first) gives a read-only page at
  `/r/<link>` anyone can open without an account. It's a frozen copy: numbers, story, moment titles
  and your reflection, with no links into the workspace and no record ids. It updates when you
  regenerate or edit your reflection. **Stop sharing** turns it off at once. Shared recaps show
  "Shared by link" in history. Search engines are told not to index it.
- **Social card**: shared links show a preview image (title, period, the top three numbers) in
  Slack, LinkedIn, X and messaging apps.
- **PDF**: download any recap or contribution record as a PDF (also from the share page); the
  numbers are the same stored values as the page and the Markdown.

## Insights (Task 27)
- **Where**: Insights in the sidebar (`/w/<ws>/insights`), between Ask Zehn and Recaps.
- **Nine cards**, each with the number, the change against the previous period of the same length,
  a small trend chart (with **Show the numbers** as a table), **How this was counted**, and
  **See the records** (drill-down to the filtered Activity feed, Goals, Check-ins or Library):
  Delivery (shipped work and milestones done), Goals (updates; on track, at risk, off track,
  stale), Blockers (raised, cleared, median days to clear), Check-in rhythm (check-ins and
  participation), Learning (completed, saved, top topics), Decisions (logged and in Memory),
  Collaboration (blockers waiting on another team, updates on shared goals), Focus balance (share
  of work by category), Agent contributions (records by agents and their share).
- **Filters**: this week, month, quarter, year to date, this year or custom dates; team; project;
  topic. **My insights** counts only your own records (private ones included) and only you see it.
- **No rankings**: team and workspace totals only; nothing is broken down by person. Each card says
  a count of records isn't a measure of value.
- **Experiment markers**: "Async standups from Oct 1" for a team or the workspace; drawn as dashed
  lines on the charts with the caveat that a marker shows timing, not cause.
- **Saved views**: save the current filters by name (private); they appear as links above the cards.
- **Custom metrics**: name a count of Activity by category, source, project, and people or agents.
  Each gets the same comparison, plain-words definition and drill-down. Admins can share one with
  everyone; each person's number counts only what they can see.

## Collaboration: comments, reactions, mentions (Task 28)
- **Where**: a **Discussion** section at the bottom of every Activity record, goal, Library item and
  Memory record. On the team check-ins page each check-in has reactions and a **Comment** link to
  its discussion page (`/w/<ws>/discuss/checkin/<id>`).
- **Reactions**: 👍 🎉 ❤️ 👀 🙏 💡 on records and on comments. Click again to remove yours; hover
  (or a screen reader) tells you who reacted.
- **Comments and replies**: comment on anything you can see; reply under any comment (one level of
  threads). Edit your own; delete your own (admins can delete any). Deleted comments show
  "Comment deleted" so replies keep their context.
- **@mentions**: type `@username` or use **Mention** to pick someone. Only people who can see the
  record are notified ("Someone mentioned you in a comment", under "Needs you"); anyone who can't
  is listed as "Not notified". Mentions are highlighted in the comment.
- **Replies notify** the person you replied to ("A reply to your comment").
- **Privacy**: a discussion is exactly as visible as its record. Comments on a private record are
  seen only by its owner; someone who can't see the record can't open its discussion page.

## Slack commands and Linear (Task 29)
- **/truezehn in Slack** (after linking your Slack account in Settings → Notifications):
  - `/truezehn checkin` opens a check-in form in Slack (what you did, what's next, blockers one per
    line, team, who can see it), prefilled with today's check-in if you already wrote one. Your
    reflection, energy and team answers are kept.
  - `/truezehn update [goal name]` opens a goal update form for goals you own or contribute to
    (status, progress, confidence, what moved). Followers are notified as usual.
  - `/truezehn ask <question>` (or just `/truezehn <question>`) answers privately in Slack with
    links to the records it cites. Same rules as Ask Zehn: only records you can see.
  - Not linked yet? The reply tells you your Slack member ID and where to paste it.
  - Every request is checked against Slack's signature; you act with exactly your TrueZehn role.
- **Admin**: the Slack app form now also takes the Signing Secret; the manifest adds the command,
  interactivity and the `commands` scope.
- **Linear** (Integrations → Linear): a workspace admin connects the Linear organization. The last
  12 months of completed issues import in the background, then new completions arrive within about
  two minutes by webhook. Each becomes "Completed ENG-12: …" in Activity, credited to the assignee.
  - People with the same verified email are matched automatically; **Member mapping** handles the
    rest (unmapped work shows under "Linear").
  - **Team for Linear work** keeps imported issues inside one team. **Sync now** and **Disconnect**
    (revokes TrueZehn's access; history stays). Read-only: TrueZehn never writes to Linear.
- **Admin → Integration apps → Linear**: the owner registers one Linear OAuth app (callback URL and
  webhook URL are shown) and pastes its Client ID, Client Secret and webhook signing secret.

## Jira, Confluence, Asana, Notion (Task 30)
- **Where**: Integrations → one card each (status, Connect, recent syncs, Sync now, Disconnect,
  Team for … work, Member mapping). The instance owner registers the apps once in Admin →
  Integration apps (Atlassian covers Jira and Confluence); each form shows the exact callback and
  webhook URLs to paste into the vendor's console.
- **Jira**: issues moved to Done arrive as Shipped ("Done ENG-7: …") with a link, credited to the
  assignee. 12 months of history import on connect; live updates through Jira webhooks that
  TrueZehn registers for your projects and refreshes weekly (Jira expires them after 30 days).
- **Confluence**: new pages arrive as Progress ("Published "Runbook""), credited to the author.
  Synced daily and on Sync now (Atlassian has no Confluence webhooks for this kind of app).
- **Asana**: completed tasks arrive as Shipped, credited to the assignee. Live updates per project
  through Asana webhooks; the secret handshake is accepted only while TrueZehn is creating the
  webhook.
- **Notion**: new pages shared with TrueZehn arrive as Progress ("Wrote "Q1 plan""). Optional live
  updates: the owner adds TrueZehn's webhook URL in Notion, the verification token appears in Admin
  to paste back.
- **Export a recap to Notion**: an admin picks the Notion page recaps go under; then the person who
  made a recap clicks **Notion** on it to create a Notion page with the same numbers, story, moments
  and reflection.
- **Everywhere**: people with the same verified email are matched automatically; unmapped work
  shows under the tool's name. Sign-ins refresh themselves (short-lived tokens are renewed and the
  new ones stored). Read-only, except the Notion export you ask for. Disconnect keeps history.

## More connectors and calendars (Task 31)
- **Integrations** now also has GitLab, Bitbucket, Azure DevOps, Trello, Shortcut, monday.com,
  Bugsnag and Zoom, plus Google Calendar and Outlook Calendar. Same card for each: status,
  connect, recent syncs, Sync now, Disconnect, team, member mapping. All are read-only and sync
  daily (and on Sync now); 12 months of history import on connect.
  - **GitLab** merged merge requests, **Bitbucket** merged pull requests and **Azure DevOps**
    completed pull requests arrive as Shipped, credited to the author.
  - **Trello** cards moved to a Done, Complete, Shipped or Released list arrive as Shipped.
  - **Shortcut** completed stories and **monday.com** items with Status "Done" arrive as Shipped.
  - **Bugsnag** errors marked Fixed arrive as Progress ("Fixed TypeError in web").
  - **Zoom** cloud recordings arrive as Progress with the share link, so meetings can be found.
- **Paste a token** for Shortcut, monday.com and Bugsnag (no app setup); Trello uses a read-only
  token from its authorize link once the owner saves the Trello API key.
- **Calendars are personal** ("Just you"): each person connects their own Google or Outlook
  calendar. Only time off is read: out-of-office events, and all-day events named like time off
  (OOO, vacation, PTO, holiday, leave). It becomes time off in TrueZehn, so check-in reminders,
  late marks and the brief skip those days. Synced daily, 30 days back to 6 months ahead;
  disconnecting removes calendar time off (time off typed by hand stays).
- **Admin → Integration apps** has a form for each vendor app (GitLab, Bitbucket, Microsoft for
  Azure DevOps and Outlook, Google, Zoom, Trello key) with the exact URLs to paste.
- **Not built**: Zendesk (no free plan) and Teamwork (planned).

## Public API, webhooks and custom sources (Task 32)
- **Where**: Settings → **API and webhooks**.
- **API keys** (`tzak_…`): name, expiry (30, 90 days or a year) and permissions: read activity, log
  work, read goals, post goal updates, search Memory, send to custom sources (admins). A key acts as
  you, with your role and only what you can see. Shown once, stored as a hash, revocable at once;
  last-used time shown.
- **REST API**: `GET /api/v1/me`, `GET|POST /api/v1/activities` (POST takes an `Idempotency-Key`
  header so retries insert once), `GET /api/v1/goals`, `POST /api/v1/goals/{id}/updates`,
  `GET /api/v1/memory?q=`, `POST /api/v1/sources/{slug}/events`. OpenAPI spec at
  `/api/v1/openapi.json`; curl example and reference on the settings page.
- **Webhooks** (admins): an https URL plus events (activity.created, checkin.submitted,
  goal.updated, memory.recorded). Only workspace-visible records are sent; check-in reflections and
  energy never are. Signed `TrueZehn-Signature: t=…,v1=…` (HMAC-SHA256), with `TrueZehn-Delivery`
  stable across retries. Retries at 1, 5 and 30 minutes; 10 failures in a row turn it off. **Send a
  test**, turn on or off, **New secret**, delete, and the last five deliveries. A copy-paste Node
  verifier is on the page.
- **Custom sources** (admins): connect any tool that can send JSON. Name it, map its fields (id,
  title, kind with value translations like `deploy=shipped`, link, time, person's email, details),
  **Try mapping** on a sample, then post events. The person with that verified email gets the
  credit (otherwise the source's own agent member); the same id is added once.

## MCP server, CLI and agent keys (Task 33)
- **MCP server** at `/api/mcp` (Streamable HTTP, works with Claude Code, Cursor, VS Code, Kiro, and
  Claude Desktop through `mcp-remote`). Authenticate with a `tzak_` API key; each tool needs its
  permission and runs as the key's owner. Tools:
  - **agent_briefing**: a context pack for an agent starting work: decisions to respect,
    processes, goals in flight, open blockers and recent shipped work, each with a link; optional
    topic.
  - **drift_check**: checks a plan against recorded decisions and processes. Flags conflicts (a
    decision says not to do this: "Avoid Elasticsearch…"), approaches a newer record replaced, and
    related records to follow, each with the matched words and a link. Deterministic, no AI.
  - **list_activity**, **list_goals**, **search_memory**, **whoami** (read), **log_work** and
    **post_goal_update** (write). No delete tools.
- **Setup guide** in Settings → API and webhooks: copy-paste config for each AI tool.
- **CLI**: one file, no install, Node 20+: `curl -fsSLO <site>/cli/truezehn.mjs`. Commands: login,
  whoami, log (with `--id` for safe retries), activity, goals, update, memory, brief, drift (exits 2
  on a conflict, so CI can stop a risky change), mcp-config.
- **Agent teammates, part 2**: Settings → Agents → **Issue MCP key** gives an agent its own API/MCP
  key. It acts as the agent (its role and teams), never as the person who made it.

## Governance: two-factor, export, deletion, retention, access review (Task 34)
- **Two-factor sign-in** (Account): set up with an authenticator app (link for phones, key to type
  in), 10 one-time backup codes, confirm with the first code. Signing in then asks for a code (or a
  backup code), with "Trust this device for 30 days". Turn off with your password.
- **Settings → Data and access** (owners and admins):
  - **Access review**: every person and agent with role, two-factor status, live sessions, keys
    and tokens with last use; **Sign out everywhere** and **Revoke keys** per person.
  - **Export**: the whole workspace as one JSON file (every table, linked by ids; secrets, tokens
    and password data never included) and the **audit log as CSV**.
  - **Retention**: keep activity, check-ins, notifications, Ask Zehn conversations and AI usage
    for 30 days to 5 years or forever; the audit log for at least a year. Applied daily.
  - **Security controls**: what protects the workspace, in plain words. TrueZehn is not SOC 2
    certified; SSO and SCIM are planned.
  - **Delete workspace** (owner): type the workspace's short name to confirm; everything in it,
    including public recap links, is removed.
- **Delete account** (Account): with your password. Owners of shared workspaces must hand over
  ownership first; workspaces where you were alone go with you.
- Controls document for reviewers: `docs/security-controls.md`.

## Website, pricing and user guides (Task 34b)
- **Marketing pages** (static, no database): **Features**, **Use cases**, **Pricing**, **Docs** and
  **About**, linked from a shared header and footer on every public page.
- **Pricing**: **Free** is available now, with every feature, while TrueZehn is in testing (a
  daily AI limit per person). **Pro** and **Business** are marked **Coming soon**, with prices to be
  announced: higher limits, longer history, single sign-on, SCIM and per-workspace AI controls.
- **Docs** at `/docs`: 11 guides from getting started to security, with previous/next links.
- **README** rewritten: what TrueZehn does, how it uses each Netlify primitive, local setup, tests.
