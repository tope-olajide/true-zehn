# TrueZehn

**Your team's daily briefing and long-term memory.** Every morning, TrueZehn tells each person what
changed, what needs their attention and what the team plans. Over time it keeps what the team
decided, learned and shipped, and turns it into recaps where every number traces back to a record.

Built on Netlify for **Netlify Unwrapped 2026** (Work tools). Free while in testing; Pro and
Business plans are coming soon (see `/pricing`). MIT licensed.

## What it does

- **Morning Brief** at each person's chosen time, with every point linked to its source.
- **Check-ins** (app or Slack) whose blockers reach the person you're waiting on; reminders skip
  holidays and calendar time off.
- **Goal Journals**: objectives and key results, updates with confidence, AI drafts, goal stories.
- **Learning Library** and **Memory**: saved reading with highlights and quoted key ideas;
  decisions, lessons and processes that can be superseded without losing history.
- **Ask Zehn** answers that cite their sources, **Standing Questions** on a schedule, and **Team
  knowledge** (blocker radar, opt-in expertise map, Start here pack).
- **Recaps** (week to year, story mode, share links, PDF/Markdown/Notion) and a private
  **contribution record**; **Insights** with plain definitions and no rankings of people.
- **Comments, reactions and @mentions** that only reach people who can see the record.
- **Integrations**: GitHub, GitLab, Bitbucket, Azure DevOps, Linear, Jira, Confluence, Asana,
  Notion, Trello, Shortcut, monday.com, Bugsnag, Zoom, Slack (with `/truezehn`), Microsoft Teams,
  Google and Outlook calendars.
- **For builders**: scoped API keys, REST API (OpenAPI at `/api/v1/openapi.json`), signed webhooks,
  custom sources, an **MCP server** with an agent briefing and drift check, a one-file **CLI**, and
  AI agents as teammates with their own access.
- **Governance**: two-factor sign-in, access review, export, retention, workspace and account
  deletion, audit log. TrueZehn is not SOC 2 certified; SSO and SCIM are planned.

User guides: `/docs` in the app (source in [`content/docs`](content/docs)).

## How it uses Netlify

| Primitive | Role |
|---|---|
| **Netlify AI Gateway** | Writes briefs, highlights, drafts, cited answers, goal stories, recap chapters. No provider key; every AI sentence must cite a record or it's rejected and a rules-based fallback is used. |
| **Netlify Database** | Postgres for everything (75 tables, 29 migrations applied on deploy), a database branch per deploy preview, visibility filtered in SQL. |
| **Netlify Blobs** | Avatars, files, recap share pages (no database on public pages), webhook buffers and signing secrets. |
| **Async Workloads** | Delayed events for every scheduled delivery (no polling), connector imports and webhook flushes, retries. |
| **Scheduled Functions** | One daily maintenance run. |

Details: [`docs/netlify-primitives.md`](docs/netlify-primitives.md).

## Run it locally

Requirements: Node 20.9+, a Netlify account (Free plan), the Netlify CLI.

```bash
npm install
npm run secrets            # prints BETTER_AUTH_SECRET, TRUEZEHN_ENCRYPTION_KEY, INSTANCE_SETUP_TOKEN
netlify link               # link to your Netlify project
netlify dev                # app + functions + local database at http://localhost:8888
```

Then open `/setup` and claim the instance with `INSTANCE_SETUP_TOKEN`. Full setup, including
environment variables per deploy context: [`docs/setup/netlify.md`](docs/setup/netlify.md).
Integration apps are registered by the instance owner in **Admin → Integration apps**; each form
shows the exact callback and webhook URLs.

## Tests

```bash
npm run typecheck          # next typegen + tsc
npm run lint
npm test                   # Vitest unit tests (rules, signatures, normalizers, schema checks)
npm run check:traceability # every Done requirement has a tagged test
E2E_BASE_URL=https://<preview> E2E_APP_URL=https://<preview> npx playwright test --project desktop
```

## Project docs

- [`docs/product-spec.md`](docs/product-spec.md): requirements (FR-001 to FR-105)
- [`docs/implementation-plan.md`](docs/implementation-plan.md): tasks, status and requirement matrix
- [`docs/architecture.md`](docs/architecture.md): modules, data model, cost firewall
- [`docs/security-controls.md`](docs/security-controls.md): security and governance controls
- [`docs/feature-log.md`](docs/feature-log.md): every shipped feature, task by task

## License

MIT
