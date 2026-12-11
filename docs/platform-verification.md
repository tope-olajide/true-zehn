# Platform verification (Task 2)

Probes live at `GET /api/internal/probe` (`?only=env|db|blobs|ai`, `?ai=1`) and `/api/internal/probe/awl`, protected by
the `x-probe-token` header (value of `INSTANCE_SETUP_TOKEN`). They become Admin → Platform Health in Task 4.

## Versions in use

| Package | Version | Note |
|---|---|---|
| next | 16.5.1 | Cache Components and Partial Prefetching enabled |
| @netlify/plugin-nextjs | 5.16.x | Declared explicitly in `netlify.toml`; the automatic install did not run on this project |
| @netlify/database | 2.0.4 | |
| drizzle-orm / drizzle-kit | 1.0.0-rc.6 | `@beta` conflicts with better-auth's peer range; rc.6 still ships `drizzle-orm/netlify-db` |
| better-auth | 1.7.30 | |
| @netlify/blobs | 11.1.12 | |
| @netlify/async-workloads | 0.0.106 | |
| @anthropic-ai/sdk | 1.18.0 | |
| netlify-cli | 27.23.1 | |

## Results

| Probe | Local (`netlify dev`) | Deploy preview #1 | Production |
|---|---|---|---|
| Database: migrations apply | Pass | Pass (branch) | Pass (applied during first production deploy) |
| Database: insert/select through Drizzle | Pass (`server` driver) | Pass (`serverless` driver) | **Pass** (367 ms incl. wake) |
| Database: tsvector generated column + GIN + `@@` | Pass | Pass | **Pass** |
| Database: transaction commit and rollback (`pool`) | Pass | Pass | **Pass** |
| Database: `pg_trgm`, `unaccent` available | Not in local emulator | **Available** | **Available** |
| Blobs: set, eventual get, strong get, delete | Hangs until linked | **Pass** (~220 ms total) | **Pass** (~200 ms) |
| AI Gateway: `claude-haiku-5-5` | Not tested | **Pass** (565 ms, 18 in / 4 out tokens) | **Pass** (543 ms) |
| Deploy context at runtime (Next.js) | `dev` | **`deploy-preview`** | **`production`** |
| Async Workloads: immediate event | n/a | **Pass** after API key added (ran ~3 s after send; preview #2) | Router delivered; result verified at CP2 |
| Async Workloads: 2-minute delayed event | n/a | n/a (scheduler runs only in production) | Verify at CP2 |
| Async Workloads: cross-context event dropped | n/a | **Pass** (production-tagged event dropped by preview) | Verify at CP2 |
| `deploySucceeded` recorded in Blobs | n/a | n/a | **Pass** (`production-deploys/latest`) |
| Code-based rate limits | n/a | Accepted by post-processing (2 rules) | Accepted (2 rules) |

## Incidents and decisions

1. **Legacy plan blocked the first production deploy.** Team `tope-olajide` was on the legacy Free plan;
   `createSiteDatabase` returned 403 "database feature not available for this account" and
   `ai_gateway_available_on_plan` was false. The owner switched the team to credit-based Free (`credit-free`) on
   Dec 10. The switch is permanent and all 17 projects on the team now share 300 credits per cycle. The usage cycle moved
   to the 11th: Nov 11 to Dec 11, then Dec 11 to Jan 11.
2. **First successful production deploy served 404.** The Netlify UI had the publish directory set to the repository
   root, so the Next.js runtime never ran. Fix: `publish = ".next"` and `[[plugins]] package = "@netlify/plugin-nextjs"`
   in `netlify.toml`. That deploy cost 15 credits.
3. **Drizzle on Netlify functions.** Drizzle rc.6's Neon-HTTP path calls the Neon 1.x client as a plain function, which
   Neon 1.x rejects. Drizzle now always runs on the pg-compatible pool from `@netlify/database` (plain `pg` locally,
   Neon's WebSocket pool on Netlify), which also gives interactive transactions.
4. **Deploy context.** Netlify sets `CONTEXT` at build time but not inside Next.js server functions. It is captured in
   `next.config.ts` (`env.TRUEZEHN_BUILD_CONTEXT`) and read as a literal `process.env` reference.
5. **Column naming.** Drizzle 1.0 has no casing option; columns are named explicitly in snake_case.
6. **Lazy clients.** Importing database code never connects, so the build never needs `NETLIFY_DB_URL`.
7. **Extensions.** Migrations never run `CREATE EXTENSION`. `pg_trgm` is available on Netlify and can be enabled in a
   later migration if fuzzy search needs it.
8. **Local Blobs.** Blobs only works under `netlify dev` once the folder is linked; it hung before linking.
9. **Standalone functions had no deploy context.** `CONTEXT` is missing at runtime in standalone Netlify functions too, so the workload saw `unknown` and dropped every event. `scripts/write-build-context.mjs` (npm `prebuild`) now writes the context into `build-context.generated.ts`, imported by both bundles.
10. **Blobs `get` on a missing key hangs inside the Next.js runtime** (30 s function timeout) while `list` and existing keys return quickly. Rule for all later code: check with `list({ prefix })` or `getMetadata`, and wrap every Blobs read in a timeout.
11. **Async Workloads API key.** The extension needs at least one API key (priority 1) at site or team level before events are accepted; scheduler interval set to 300 s.
12. **Local Netlify build on Windows** fails on a symlink permission (EPERM) inside the Next.js runtime; builds are
   verified on Netlify deploy previews instead (free).

## Credits

| Point | Credits |
|---|---|
| Failed deploys (2) | 0 |
| First successful production deploy (served 404) | 15 |
| Deploy previews (3 builds) and probe calls | Small compute and AI (owner to read from Usage & billing) |

## Task 3: landing page measurements

| Measure | Result |
|---|---|
| First load (gzip, HTML + JS + CSS) | 246 KB (budget 300 KB) |
| Page type | Static prerender, no database or AI calls |
| axe (WCAG 2.2 A/AA), dark and light, desktop and mobile | 0 violations (local build) |
| Lighthouse, local production build, mobile emulation | Accessibility 100, Best practices 100, SEO 100, Performance 77 to 97 across runs (LCP about 1.1 s; total blocking time 200 to 1,100 ms varies with local CPU load) |
| Lighthouse on a deploy preview | Lower (Performance 62, SEO 60): previews add Netlify's toolbar script and a noindex header. Re-measure on production at CP3. |

