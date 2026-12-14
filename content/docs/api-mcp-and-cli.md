# API, MCP and CLI

You can connect your own tools, scripts and AI assistants to TrueZehn through API keys, webhooks, an MCP server and a command line tool.

## API keys

Open **Settings → API and webhooks**. Create a key (it starts with `tzak_`). Give it a name, an expiry (30 days, 90 days or a year) and permissions:

- read activity
- log work
- read goals
- post goal updates
- search Memory
- send to custom sources (admins only)

A key acts as you, with your role and only what you can see. It is shown once and stored as a hash. You can revoke it at once, and its last-used time is shown.

## REST API

- `GET /api/v1/me`
- `GET /api/v1/activities` and `POST /api/v1/activities`
- `GET /api/v1/goals`
- `POST /api/v1/goals/{id}/updates`
- `GET /api/v1/memory?q=`
- `POST /api/v1/sources/{slug}/events`

The OpenAPI spec is at `/api/v1/openapi.json`. The settings page has a curl example and a reference.

Send an `Idempotency-Key` header with `POST /api/v1/activities`. A retry with the same key inserts only once.

## Webhooks

Admins can add a webhook: an https URL plus events. The events are `activity.created`, `checkin.submitted`, `goal.updated` and `memory.recorded`. Only workspace-visible records are sent. Check-in reflections and energy are never sent.

Each delivery is signed with the header `TrueZehn-Signature: t=…,v1=…`, using HMAC-SHA256. The `TrueZehn-Delivery` header stays the same across retries.

Failed deliveries are retried at 1, 5 and 30 minutes. After 10 failures in a row, the webhook turns off. You can **Send a test**, turn it on or off, create a **New secret**, delete it, and see the last five deliveries. A copy-paste Node verifier is on the page.

## Custom sources

Admins can connect any tool that can send JSON. Name the source and map its fields: id, title, kind (with value translations such as `deploy=shipped`), link, time, person's email and details. Use **Try mapping** on a sample, then post events. The person with that verified email gets the credit. Otherwise the source's own agent member does. The same id is added once.

## MCP server

The MCP server is at `/api/mcp`. It uses Streamable HTTP and works with Claude Code, Cursor, VS Code, Kiro, and Claude Desktop through `mcp-remote`. Authenticate with a `tzak_` key. Each tool needs its permission and runs as the key's owner. The setup guide in **Settings → API and webhooks** has copy-paste config for each tool.

Tools:

- **agent_briefing**: a context pack with decisions to respect, processes, goals in flight, open blockers and recent shipped work.
- **drift_check**: checks a plan against recorded decisions and processes, and flags conflicts. It uses no AI.
- **list_activity**, **list_goals**, **search_memory** and **whoami**: read tools.
- **log_work** and **post_goal_update**: write tools.

There are no delete tools.

## CLI

The CLI is one file that needs Node 20 or later and no install:

```
curl -fsSLO <site>/cli/truezehn.mjs
```

Commands: `login`, `whoami`, `log` (use `--id` for safe retries), `activity`, `goals`, `update`, `memory`, `brief`, `drift` and `mcp-config`. `drift` exits with code 2 on a conflict, so a CI job can stop a risky change.

## Agent teammates and agent keys

In **Settings → Agents**, create an agent with a name, a description and a role of Member or Read-only. Agents can't sign in on the web and never get their creator's permissions. Their work is labelled Agent.

The creator or an admin can issue a token with scopes for check-ins and activity, valid for 7, 30 or 90 days, with up to 5 active. It is shown once. Agents post with `Authorization: Bearer tzat_…` to `POST /api/v1/agent/checkins` and `/api/v1/agent/activities`. Activity needs a stable `id`, so retries are safe.

Use **Issue MCP key** to give an agent its own API and MCP key. It acts as the agent, never as the person who made it. You can revoke tokens, turn an agent off, or delete it. Past work stays.

## Related

- [Activity and integrations](/docs/activity-and-integrations)
- [Library and memory](/docs/library-and-memory)
- [Security and admin](/docs/security-and-admin)
