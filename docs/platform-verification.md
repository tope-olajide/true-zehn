# Platform verification (Task 2)

Probes live at `GET /api/internal/probe` (`?only=env|db|blobs|ai`, `?ai=1`) and `/api/internal/probe/awl`, protected by
the `x-probe-token` header (value of `INSTANCE_SETUP_TOKEN`). They become Admin → Platform Health in Task 4.

## Versions in use

| Package | Version | Note |
|---|---|---|
| next | 16.5.1 | Cache Components and Partial Prefetching enabled by the scaffold |
| @netlify/database | 2.0.4 | |
| drizzle-orm / drizzle-kit | 1.0.0-rc.6 | `@beta` (beta.22) conflicts with better-auth's peer range (`>=1.0.0-rc.1`); rc.6 still ships `drizzle-orm/netlify-db` |
| better-auth | 1.7.30 | |
| @netlify/blobs | 11.1.12 | |
| @netlify/async-workloads | 0.0.106 | |
| @anthropic-ai/sdk | 1.18.0 | |
| netlify-cli | 27.23.1 | |

## Results

| Probe | Local (`netlify dev`, unlinked) | `dev` branch deploy | Production (CP1) |
|---|---|---|---|
| Database: migrations apply | Pass (2 migrations) | Pending | Pending |
| Database: insert, select via Drizzle | Pass | Pending | Pending |
| Database: tsvector generated column + GIN + `@@` query | Pass | Pending | Pending |
| Database: transaction commit and rollback via `pool` | Pass | Pending | Pending |
| Database: `pg_trgm` available | Not available in local emulator | Pending | Pending |
| Blobs: strong and eventual read in context-named store | Hangs (project not linked; no `SITE_ID`) | Pending | Pending |
| Async Workloads: immediate event | Not testable before extension install | Pending | Pending |
| Async Workloads: 2-minute delayed event | Not testable outside production | n/a | Pending |
| Async Workloads: event from another context is dropped | Pending | Pending | Pending |
| AI Gateway: `claude-haiku-5-5` call | Inactive locally (needs link + one production deploy) | Pending | Pending |
| `deploySucceeded` event recorded in Blobs | n/a | Pending | Pending |
| `dev` branch deploy has its own database branch | n/a | Pending | n/a |
| Per-context env values (`TRUEZEHN_ENCRYPTION_KEY`) | n/a | Pending | Pending |
| Code-based rate limit (`/api/auth/*` 20/min) | n/a | Pending | Pending |

## Decisions so far

- **Drizzle client:** `drizzle({ client: getDatabase() })`. Passing a connection string always selects Neon's HTTP
  driver, which fails against the local Postgres. Passing the `@netlify/database` client lets Drizzle use the same driver
  Netlify chose for the runtime (`server` locally).
- **Column naming:** Drizzle 1.0 has no `casing` option for schema or queries, so columns are named explicitly in
  snake_case (`timestamp("created_at", ...)`).
- **Lazy clients:** `getDb()` and `getRawDb()` create clients on first use, so importing database code never connects
  (cost firewall) and the build never needs `NETLIFY_DB_URL`.
- **Extensions:** migrations never run `CREATE EXTENSION`; availability is probed read-only so a missing extension cannot
  block a production publish.
- **Context detection:** in Next.js server code under `netlify dev`, `CONTEXT=dev` and `NETLIFY_DEV=true` are visible.
  Production and branch-deploy values are confirmed after CP1.

## Credits

| Point | Credits used (from Netlify) |
|---|---|
| Before CP1 | Not yet recorded |
| After CP1 | Pending |
