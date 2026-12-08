# TrueZehn: UI/UX Specification

Companion to the [revised product spec](./product-spec.md) and [architecture](./architecture.md). Original spec §5
(screens), §13 (visual direction), and §14 (voice) still apply where this document is silent.

## 1. Principles

- **Linear-like clarity for work** (Morning Brief, Check-ins, Activity): calm density, fast keyboard paths, status at a glance.
- **Notion-like organization for knowledge** (Library, Memory, Goal Journals): readable pages, clear hierarchy.
- **Story pacing for recaps**: one idea per screen, large verified numbers, evidence receipts. Original execution, no
  borrowed branding.
- **Raycast-like quick actions**: a jump menu (Ctrl/Cmd+K) reaches every action and record.
- Each page reveals what its task needs. Advanced controls live behind "More filters", settings pages, or detail drawers.
- No KPI walls. The Morning Brief shows the brief story first, then a few sections, with details on demand.

## 2. Component library rule

**shadcn/ui is the primary component library**, with Tailwind CSS and Lucide icons. Standard controls are never built
from scratch. shadcn components are themed to TrueZehn's design system (never the default look) and composed into
product components per module. No dependency is added when shadcn/ui or an existing dependency covers the need.

### 2.1 shadcn usage map

| Need | shadcn components |
|---|---|
| Buttons | Button, Button Group, Toggle, Toggle Group |
| Forms | Field, Input, Input Group, Textarea, Label, Checkbox, Switch, Radio Group, Slider, Input OTP, Native Select (mobile) |
| Overlays | Dialog, Alert Dialog, Sheet (evidence, details), Drawer (mobile), Popover, Hover Card, Tooltip |
| Menus | Dropdown Menu, Context Menu, Command (jump menu), Select, Combobox |
| Structure | Sidebar, Navigation Menu (landing), Breadcrumb, Tabs, Accordion, Collapsible, Separator, Scroll Area, Resizable |
| Data | Card, Item, Badge, Avatar, Table, Data Table, Pagination, Progress, Chart |
| Feedback | Toast (Sonner), Alert, Skeleton, Spinner, Empty, Kbd |
| Dates | Calendar, Date Picker |
| Ask Zehn | Chat, Message, Message Scroller, Prompt Input, Suggestion, Inline Citation, Sources (shadcn AI patterns, copied in) |

## 3. Design system

### 3.1 Color (OKLCH CSS variables, dark-first)

| Token | Dark | Use |
|---|---|---|
| `--background` | #0D1420 | App canvas |
| `--sidebar` | #111B2A | Navigation surface |
| `--card` | #172334 | Cards and panels |
| `--popover` / raised | #1D2B3E | Hover, popovers, selected panels |
| `--foreground` | #EDF2F8 | Primary text |
| `--muted-foreground` | #9AA9BB | Secondary text |
| `--border` | #2A394D | Borders and dividers |
| `--primary` | #8193FF | Primary action, selection |
| `--success` | #43B8A8 | Learning, positive progress |
| `--attention` | #E3B15F | Attention and editorial highlight |
| `--destructive` | #E16C6C | Real blockers and destructive actions only |
| `--info` | derived from primary | Neutral information |
| `--chart-1..5` | indigo, teal, amber, slate, rose | Charts |

Light theme: warm canvas #F6F7F8, white surfaces, ink text, accents adjusted for 4.5:1 contrast. Color communicates
meaning; status always pairs color with text and an icon.

### 3.2 Typography

- Geist for UI, Geist Mono for metadata (timestamps, IDs, counts).
- Instrument Serif only for the Morning Brief headline and recap chapter titles.
- Scale: display 36/40, h1 28/34, h2 22/28, h3 18/24, body 15/24, small 13/20, caption 12/16.

### 3.3 Layout and shape

- Sidebar 248 px expanded, 72 px collapsed. Top bar 56 px.
- Reading width 720 px; content maximum 1200 px; 12-column grid; optional 320 px right rail on wide screens.
- 4 px spacing grid. Radius 12 px for cards, 8 px for controls. 1 px borders.
- Depth comes from surface steps (background, card, raised) plus one overlay shadow.

### 3.4 Motion

150 to 200 ms in the app, 300 to 400 ms in recaps. `prefers-reduced-motion` replaces movement with fades or nothing.

### 3.5 Variants

- Button: primary, secondary, outline, ghost, destructive, link; sizes sm, md, lg, icon.
- Badge: status (On track, At risk, Off track, Completed, Not started, Archived); source (Sample, Live, Manual, AI,
  Agent); visibility (Private, Team, Workspace).
- Card: default, interactive (hover and focus ring), story (recap chapters).

### 3.6 Voice

Clear, warm, grounded (original spec §14). Precise verbs: saved, completed, merged, published, reported, suggested,
verified. Never "crushed it", never rank people, never claim more than the data shows.

## 4. Product components

| Area | Components |
|---|---|
| Shell | AppShell, WorkspaceSwitcher, ModuleNav, TopBar, JumpMenu (log work, check in, save link, ask Zehn, go to person, team, goal, project), NotificationBell, DemoBanner |
| Shared | PageHeader, SectionCard, FilterBar (+ More filters), SavedViewMenu, EmptyState, ErrorState, EvidenceDrawer, SourceBadge, StatusBadge, VisibilityBadge, AgentBadge, AiLabel (model + time), HowCounted, PersonChip, ProjectChip, GoalChip, DateRangePicker, SetupGuide (stepper), ConnectionStatus, PermissionList |
| Morning Brief | BriefHeadline, KeyPoints, AttentionList, WhatMovedList, WhatsNextList, ActionItems, YourGoalsStrip, StandingAnswersList, FocusList, TeamPulse, SixtySecondMode, ListenControl, AwayCatchUp, DiscoveryCard |
| Check-ins | CheckInForm, PlanFollowUp, ActivityAttachmentList, TeamHighlights, DictationButton |
| Activity | ActivityTimeline, ActivityCard, ActivityDetail |
| Teams & People | OrgMap, TeamProfile, MemberProfile, ContributionRecord |
| Goal Journals | GoalCard, GoalTree, GoalProgress, ProgressHistoryChart, ConfidenceTrail, MilestoneList, GoalUpdateEditor, GoalUpdateFeed, EvidenceGapNote, LinkSuggestions |
| Library | LibraryItemCard, CaptureDialog, ReaderView, HighlightList |
| Memory | MemoryRecordCard, DecisionForm, LessonForm, RelationshipExplorer |
| Ask Zehn | AskChat, CitationChip, SourcesPanel, StandingQuestionEditor, PresetLibrary, AnswerDiff |
| Insights | InsightCard (with previous-period comparison), InsightChart, MetricDefinition, ExperimentMarker |
| Recaps | RecapBuilder, RecapStory, RecapChapter, BigNumber, ShareCard |
| Notifications | NotificationCentre, PreferencesMatrix, ScheduleEditor, DeliveryHistoryTable |
| Admin | UsageMeter, PlatformHealth |

## 5. Screens

### 5.1 Public and sign-in

- **Landing** (static, no database): top nav (wordmark, Product, How it works, Sign in, Explore the demo); hero
  ("Your team's work has a story. TrueZehn helps you see it."); a Morning Brief preview built from real components and
  labelled "Sample"; three pillars (See what moved, Keep what you learn, Remember what you achieved); how it works
  (Connect, Capture, Connect the dots, Reflect); agent teammates; recap preview; footer (privacy, docs, source).
- **Sign in**: username or email, password, show-password toggle, "Forgot password?" explains admin reset links (and
  email reset once configured).
- **Register**: username with availability hint, display name, optional email, password with strength meter, honeypot.
  When sign-ups are capped: a clear "Sign-ups are paused today" state.
- **Owner setup** (`/setup`): setup token, owner username and password; disappears once claimed.
- **Reset link**: new password form for a valid one-time link; expired-link state.

### 5.2 Onboarding

Multi-step, one decision per step, skip where optional: Welcome (create a workspace or explore a sample) → Workspace
(name, timezone, week start, date format) → Team → Your role (tailors defaults only) → Your morning routine (brief time,
days, timezone, channels) → Connect a source → Add a goal → Capture something learned → Done (first Morning Brief).
Modules add their steps through the registry; unfinished modules' steps do not appear.

### 5.3 Morning Brief (Today)

Hierarchy (original spec §5.3, §13.5, FR-094):

1. Greeting, date, workspace or team, last-updated time, For me / Team toggle, date navigation (past briefs are
   immutable snapshots).
2. **BriefHeadline** (Instrument Serif) and **KeyPoints** (three bullets), AiLabel, View evidence, Regenerate.
3. Sections, each compact with "Show all": Your attention, What moved, What's next (teammates' plans), Action items,
   Your goals, Standing answers.
4. Right rail (wide screens): Your focus (add, reorder) and upcoming milestones.
5. Team pulse (team-level numbers only, never a mood board).

Modes (FR-095): **60-second mode** (J/K or arrow keys step through items with a progress bar; "Done for today" marks the
brief read and cancels the not-viewed reminder); **Listen** (browser speech, play/pause, voice picker, no external
calls); **Since you were away** (after leave or 2+ unopened working days, one brief covering the gap); **New since
yesterday** markers.

Interactions: "Why am I seeing this?" opens the evidence and ranking reason; mark reviewed; dismiss with optional reason.

### 5.4 Check-ins

- Form: plan follow-up first (yesterday's plan items as Done / Carry over / Drop), then progress, plan for today,
  blockers ("waiting on @person"), optional learning, optional private reflection and energy (clearly marked Private).
- Auto-attached activity list (removable), "Draft from my work" (AI, editable), optional dictation button with privacy
  note, visibility label on every field.
- Team view: Team highlights (AI-labelled, each point links to its check-in; original words untouched), per-person
  check-ins, blockers grouped, history by date.
- States: not working today, snoozed, submitted (editable until end of day), late.

### 5.5 Activity

Filter bar (date range, team, person, project, category, source; More filters: automated/human, agent/human), views
(All, Mine, Team, Project, saved views), timeline grouped by day, cards (actor, action, object, time, source badge,
summary, chips), detail drawer (normalized record, source link, linked records, AI interpretation labelled, comments).
Raw payloads are never shown. Filters persist when navigating into a record and back.

### 5.6 Teams & People

- **Org map**: accessible tree of nested teams (keyboard navigable), optional manager lines, private teams marked.
- **Team profile**: focus this week (from plans), members with local time and status, goals at a glance, what shipped,
  decisions and learning, open blockers, Start here pack.
- **Member profile**: avatar, bio, local time, working hours, out-of-office, teams, shared work, goals, contribution
  record (visible to the person; shared only by them). Private items never appear.

### 5.7 Goal Journals

- List (My, Team, All; grouped by status or team) and tree view (objectives → key results, up to 3 levels).
- Detail: statement, owner, contributors, followers, status, confidence, progress with roll-up explanation, progress
  history chart, confidence trail, milestones, update feed (Markdown with images), tabs for Linked work, Decision log,
  What we learned, Story (AI); evidence gap note shown privately to the owner first.
- Update editor: Markdown with paste-expand, images, status, progress, confidence, "Draft with AI" (labelled, editable),
  publish to followers.

### 5.8 Library

Views (Inbox, Reading, Completed, Highlights, Notes, Team Library, saved searches); capture dialog (URL, quick note,
book/course, PDF upload); reader view (clean text, highlights, reflections, AI summary and key ideas labelled and
editable, links to goals and projects); learning goals with optional, non-punishing streaks.

### 5.9 Memory

Search and filters on top; recent decisions and lessons; grouping by project, topic, time; detail panel with full record
and evidence; decision template (context, decision, alternatives, rationale, owner, date, consequences, review date) and
lesson template (situation, what happened, what we learned, what changes); supersedes link; compact relationship
explorer for one record.

### 5.10 Ask Zehn and Standing Questions

- Ask Zehn: Resizable split view (conversation and sources), Prompt Input with filters (time, team, project, source,
  agent/human), Suggestion chips, streamed Message with Inline Citations, Sources panel (title, type, date, link),
  coverage note, Save as memory, history and saved answers.
- Standing Questions: editor (question, scope, cadence, day, time slot, channels), preset library, delivery history with
  AnswerDiff (what's new since last delivery).

### 5.11 Insights

Nine dimension cards (delivery, goals, blockers, check-in rhythm, learning, decisions, collaboration, focus balance,
agent contributions), each with value, previous-period comparison, definition (HowCounted), and drill-down to filtered
Activity. Filters: team, dates, tags. My insights (private). Experiment markers on charts with a correlation caveat.
No leaderboards anywhere.

### 5.12 Recaps

Builder (period, audience, preview included sources, generate, review and edit, visibility); story mode (full-screen
chapters, progress, keyboard and swipe, chapter list, reduced-motion version); scroll mode; compare periods; history;
share (revocable link, social card, PDF, Markdown). Every number has "How this was counted" and evidence. AI
interpretation is visually distinct from measured facts and human-authored reflections.

### 5.13 Notifications

Bell with unread count; popover (latest, mark all read); full page (filters by category, read/unread, team; history);
preferences matrix (category by channel with Connected / Not configured status, immediate or digest, quiet hours, focus
mode, working days, timezone, team overrides, snooze); schedule editor; delivery history table (sent, delivered,
failed, retrying).

### 5.14 Integrations

Directory grouped by category (Developer tools, Project management, Communication, Calendar, Knowledge, AI tools,
Authentication). Each card: name, neutral icon or permitted logo, status, permission list, last sync, Manage. Detail:
setup guide (stepper), connect/disconnect, repository or project scope, sync now, sync history, errors with fixes.

### 5.15 Settings, account, admin

- Settings (separate pages): workspace; members and roles; teams; check-ins; briefs; notifications and schedules;
  privacy and data; security; AI controls.
- Account: profile, password, sessions, devices (push), personal access tokens.
- Admin (owner): setup, judge access, integration apps, usage and limits (AI estimate, quotas, sign-up caps, low-power
  mode, link to Netlify usage), platform health.

## 6. States (designed everywhere)

| State | Treatment |
|---|---|
| Loading | Skeletons shaped like the content; streamed sections; no full-screen spinner |
| First load after idle | Skeletons stream while the database wakes |
| Empty | Empty component with one primary action and a sentence on why it matters |
| Error | ErrorState with what failed and Retry when retryable |
| Success | Sonner toast, short and specific |
| Disabled | Control stays visible with a Tooltip explaining why |
| AI generating | Streamed text or progress with the operation name |
| AI unavailable or budget reached | Records and metrics shown with an Alert explaining why prose is missing |
| Not configured | ConnectionStatus plus SetupGuide |
| Sample, Live, Agent | SourceBadge on every record; DemoBanner on sample workspaces |

## 7. Responsive behaviour

- Desktop: full sidebar, wide content, optional right rail.
- Tablet: collapsible sidebar; two columns become one where needed.
- Mobile: sidebar becomes a Sheet, details become a Drawer, single column, full-width actions, filter sheet, swipeable
  recap chapters. Check-ins and capture are comfortable on a phone.

## 8. Accessibility (WCAG 2.2 AA)

- Every action works from the keyboard with a visible focus ring; jump menu and 60-second mode have documented keys (Kbd).
- Live regions announce streamed answers and toasts.
- Text contrast at least 4.5:1 in both themes; status never relies on color alone.
- Org map, recaps, and charts have text alternatives.
- Automated axe checks run on every page in end-to-end tests.
