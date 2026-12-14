# TrueZehn security and governance controls

What TrueZehn does today, written for a security review. **TrueZehn is not SOC 2 certified** and
makes no compliance claim; this document describes controls, not an audit result (FR-077). A unit
test fails if any source file or document claims SOC 2 certification.

## Access

| Control | Where |
|---|---|
| Accounts with hashed passwords (Better Auth), 30-day sessions refreshed daily | `src/server/auth/index.ts` |
| Sign-in lockout after repeated failures; per-IP rate limits on `/api/auth/*` (20/min) and `/api/*` (120/min) | `src/server/auth/index.ts`, `netlify.toml` |
| Two-factor sign-in: TOTP authenticator apps and 10 one-time backup codes | Account → Two-factor sign-in |
| Sign out other devices (yourself); sign a member out everywhere (admins) | Account; Settings → Data and access |
| Roles: owner, admin, team lead, member, read-only; checked on every action | `src/server/authz/policy.ts` |
| Agents are separate members with their own role and tokens; they never inherit a person's access and can't sign in | Settings → Agents |
| Access review: every member's role, two-factor status, live sessions, keys and last use | Settings → Data and access |

## Data

| Control | Where |
|---|---|
| Record visibility (private, team, workspace) filtered in SQL, checked again in code, applied to AI prompts, notifications, webhooks and exports | `src/server/activity/service.ts` (`visibleTo`) and each module |
| Tokens and API keys stored as SHA-256 hashes and shown once; integration credentials and webhook secrets encrypted with AES-256-GCM | `src/server/security/tokens.ts`, `src/server/github/crypto.ts` |
| Outbound requests (link capture, webhooks) through an SSRF guard with pinned DNS | `src/server/library/fetch-safe.ts` |
| Inbound webhooks (GitHub, Slack, Linear, Jira, Asana, Notion) signature-checked before anything is stored | `src/app/api/webhooks/*` |
| Workspace export: every workspace table as JSON, secrets removed; completeness checked against the schema by a test | Settings → Data and access → Export |
| Workspace deletion: every workspace row removed through ON DELETE CASCADE (checked by a test), public recap links removed first | Settings → Data and access → Delete workspace |
| Account deletion with password; owners of shared workspaces must hand over first | Account → Delete account |
| Retention: activity, check-ins, notifications, Ask Zehn, AI usage and audit (audit at least a year), applied daily | Settings → Data and access → Retention |
| Audit log of sensitive actions, with CSV export | Settings → Audit log; Data and access |

## AI

| Control | Where |
|---|---|
| AI runs only on the server through Netlify AI Gateway; no provider key in the app | `src/server/ai/gateway.ts` |
| The model sees only records the reader can see, as short references; output that cites unknown records is rejected | each module's `rules.ts` |
| Per-person daily cap, monthly AI budget and low-power mode, set by the instance owner | Admin → Usage & limits |

## Not available (planned)

- Single sign-on (SAML or OIDC) and SCIM provisioning.
- Per-workspace AI on/off switch (today AI limits are instance-wide).
- An independent audit or certification.
