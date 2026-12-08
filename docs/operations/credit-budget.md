# Netlify credit budget (Free plan)

TrueZehn must be built, submitted, judged, and kept live through Dec 31, 2026 on Netlify's Free plan, with no paid
services. This budget assumes one 300-credit allowance covers everything and that no other project on the Netlify team
uses credits. If the cycle resets before Dec 31, the extra allowance is headroom, not a plan.

## Rates (Netlify docs, Dec 2026)

| Meter | Credits |
|---|---|
| Successful production deploy | 15 each |
| Deploy previews, branch deploys, failed deploys, rollbacks | 0 |
| Compute (functions, scheduled, background, database) | 10 per GB-hour |
| Database on Free | about 10 per awake hour at 1 compute unit; sleeps after 5 idle minutes (about 0.8 per wake) |
| Bandwidth | 20 per GB |
| Web requests | 2 per 10,000 |
| AI Gateway | 180 per USD of model usage (claude-haiku-5-5: $0.10 / $0.50 per million tokens) |

When credits run out, every project on the team pauses until the cycle resets. There is no overage on Free.

## Budget

| Phase | Item | Basis | Credits |
|---|---|---|---|
| Build (to Dec 14) | Production deploys | 3 × 15 (CP1, CP2, CP3) | 45 |
| | Branch and preview checks | about 3 database-hours | 30 |
| | Production setup | demo AI content, GitHub backfill, checks | 30 |
| | AI during development | manual checks only; tests use the fake client | 15 |
| Judging (Dec 15 to 18) | Judge sessions | about 4 database-hours plus AI | 60 |
| Live to Dec 31 | Delivery windows | 2 short wake-ups a day (Lagos and US Pacific mornings) | 35 |
| | Public sign-ups | capped at 2 a day, 15 total | 25 |
| | Landing traffic, functions, Async Workloads scheduler | | 25 |
| Reserve | | | 35 |
| **Total** | | | **300** |

New features add no scheduled wake-ups by default: Standing Questions default to the brief slot, agent writes are
buffered in Blobs, and Listen and dictation run in the browser.

## Controls in the app

- Defaults: 30 AI actions per user per day (judge 100); monthly AI budget 60 estimated credits (judge exempt up to a
  hard cap); one sample workspace per user; sign-ups capped at 2 per day.
- **Low-power mode** (Admin → Usage & limits, stored in Blobs, no redeploy): sign-ups closed; scheduled deliveries only
  for the owner and judge; AI regeneration only for the owner and judge; GitHub ingestion only on Sync now.

## Thresholds

| Usage | Action |
|---|---|
| Over 150 credits before Dec 14 | Turn on low-power mode |
| Over 225 credits at any time | Turn on low-power mode |
| Over 250 credits | No new preview sessions; production only |

## Daily routine

1. Open Netlify → Usage & billing; note total credits used and the breakdown (deploys, compute, database, AI, bandwidth).
2. Add a row to [credit-log.md](./credit-log.md).
3. Compare with the budget; apply the thresholds above.
4. Check that no other project on the team is consuming credits.

## Release protocol

- `main` is production; merges only at checkpoints, each approved by the owner.
- CP1: after Task 2. CP2: end of Task 16 or Dec 12 18:00 PT, whichever comes first. CP3: Task 35, no later than Dec 14
  12:00 PT.
- After CP3: no merges to `main` until winners are announced on Dec 18. After that, production deploys only within
  budget. The app stays public and free through Dec 31.
