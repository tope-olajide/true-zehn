# TrueZehn: Quality Requirements

## 1. Quality bar

- No mocks presented as real, no dead controls, no placeholder screens in deployed builds.
- No sample data presented as live. Sample records carry a Sample badge; sample workspaces show a banner.
- Data survives refresh: every user action that looks saved is saved in Netlify Database.
- An integration without credentials shows "Not configured" with its setup guide; it never pretends to be connected.
- A disabled control stays visible and explains why in a tooltip.
- AI output is labelled, cites evidence, and never invents events, owners, deadlines, metrics, or decisions.

## 2. Definition of Done (every task)

1. Unit and integration tests pass; the task's end-to-end and axe tests pass.
2. `npm run typecheck` and `npm run lint` are clean.
3. Every visible control works, or is disabled with a reason.
4. Loading, empty, error, success, disabled, and (where relevant) AI and Not configured states are designed.
5. Privacy tests pass (private records never reach other people or team AI context).
6. No new path lets unauthenticated traffic reach the database (DB-spy tests).
7. Docs and setup guides are updated; the [traceability matrix](./implementation-plan.md#traceability-matrix) lists the
   task's requirements with tagged tests (for example `@FR-041`). `npm run check:traceability` passes.
8. The demo works on the `dev` branch deploy where relevant.
9. Credit usage is logged in [credit-log.md](./operations/credit-log.md).

## 3. Slice gate

The next slice starts only when the previous slice's acceptance tests pass, its demo works on `dev`, and its guides
exist.

## 4. Release gates (before CP3)

- A reviewer reaches every shipped module with only the demo account credentials, in an incognito window.
- Netlify Database proof: records persist, appear across modules, and back every AI statement.
- AI Gateway proof: Morning Brief and the other shipped AI features generate live through the gateway; Regenerate works.
- Every AI claim opens real evidence the viewer is allowed to see.
- Every navigation item leads to a finished module.
- Production visibility is public; no secrets are exposed to the browser.
- The final production deploy is smoke-tested in an incognito window.

## 5. Test strategy

| Layer | Tool | Scope |
|---|---|---|
| Unit | Vitest | Pure logic: ranking, scheduling, DST, roll-ups, diffing, validation, crypto |
| Integration | Vitest + `@netlify/database-dev` | Services against a real Postgres with migrations applied |
| Contract | Vitest + msw | Provider payload normalization and webhook signatures |
| End-to-end | Playwright | User journeys per task, run against `netlify dev` and the `dev` branch deploy |
| Accessibility | `@axe-core/playwright` | Every page, both themes |
| Cost firewall | DB-spy tests | Public pages, webhook receivers, share pages make zero database calls |
| AI | Fake AI client | Deterministic fixtures; production refuses to start with the fake client enabled |

## 6. Accessibility

WCAG 2.2 AA: keyboard operation everywhere, visible focus, live regions for streamed answers and toasts, contrast at
least 4.5:1, status never by color alone, text alternatives for charts, org map, and recaps.

## 7. Performance

- Landing page static, first load under 300 KB, Lighthouse 95 or higher.
- App pages stream skeletons immediately, including while the database wakes from sleep.
- Lists use cursor pagination; no unbounded queries.
