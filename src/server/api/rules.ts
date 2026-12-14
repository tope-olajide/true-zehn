/**
 * Public API rules (Task 32), pure and function-safe: key format and scopes, webhook signatures,
 * idempotency keys, and the custom-source mapping (FR-031, FR-055, FR-068).
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { ApiScope, TokenScopeValue } from "../db/schema/agents";
import type { SourceMapping } from "../db/schema/api";

export const API_KEY_PREFIX = "tzak_";
export const WEBHOOK_SECRET_PREFIX = "whsec_";

export const SCOPE_LABELS: Record<ApiScope, string> = {
  "activities:read": "Read activity you can see",
  "activities:write": "Log work as you",
  "goals:read": "Read goals you can see",
  "goals:write": "Post goal updates as you",
  "memory:read": "Search Memory you can see",
  "sources:write": "Send events to custom sources (admins)",
};

/** Bearer tzak_<43 chars> → the secret part, or null. */
export function parseApiKey(header: string | null): string | null {
  const m = /^Bearer\s+tzak_([A-Za-z0-9_-]{43})$/.exec(header?.trim() ?? "");
  return m ? m[1] : null;
}

export function hasScope(scopes: TokenScopeValue[], needed: ApiScope): boolean {
  return scopes.includes(needed);
}

/**
 * `TrueZehn-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`. Receivers should
 * reject timestamps older than 5 minutes and compare in constant time (see verifyWebhook).
 */
export function signWebhook(secret: string, body: string, nowMs = Date.now()): string {
  const t = Math.floor(nowMs / 1000);
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex")}`;
}

/** Reference verifier (also published in the docs for receivers). */
export function verifyWebhook(secret: string, body: string, header: string | null, nowMs = Date.now(), toleranceSec = 300): boolean {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !/^[a-f0-9]{64}$/.test(parts.v1 ?? "")) return false;
  if (Math.abs(nowMs / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest();
  const given = Buffer.from(parts.v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Webhook targets: HTTPS only, no credentials, no localhost-style hosts (DNS is checked again at send). */
export function webhookUrlProblem(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return "Enter a full URL, like https://example.com/hooks/truezehn.";
  }
  if (u.protocol !== "https:") return "Webhooks must use https://.";
  if (u.username || u.password) return "Leave usernames and passwords out of the URL.";
  if (/^(localhost|.*\.local|.*\.internal|\d+\.\d+\.\d+\.\d+|\[.*\])$/i.test(u.hostname)) return "Use a public host name, not an IP address or local name.";
  if (raw.length > 500) return "That URL is too long.";
  return null;
}

/** API idempotency: the caller's Idempotency-Key is scoped to the key that sent it, so callers can't collide. */
export function apiIdempotencyKey(tokenId: string, header: string | null, fallback: string): string {
  const k = header?.trim();
  if (k && /^[\x21-\x7e]{8,200}$/.test(k)) return `api:${tokenId}:${createHash("sha256").update(k).digest("hex").slice(0, 40)}`;
  return `api:${tokenId}:${fallback}`;
}

// Custom sources ------------------------------------------------------------------------------------

const KINDS = ["shipped", "progress", "decision", "blocker", "plan", "action"] as const;
type Kind = (typeof KINDS)[number];

/** Reads `a.b.0.c` from an object; only own, plain properties (no prototype walking). */
export function readPath(obj: unknown, path: string | undefined): unknown {
  if (!path) return undefined;
  let cur: unknown = obj;
  for (const seg of path.split(".").slice(0, 12)) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (seg === "__proto__" || seg === "constructor" || seg === "prototype") return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

const str = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

export type Mapped = { externalId: string; title: string; kind: Kind; url: string | null; body: string | null; occurredAt: Date; userEmail: string | null };

export function mappingProblem(m: Partial<SourceMapping>): string | null {
  const path = /^[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+){0,11}$/;
  if (!m.externalId || !path.test(m.externalId)) return "Say which field holds a unique id (like id or data.issue.id).";
  if (!m.title || !path.test(m.title)) return "Say which field holds the title.";
  for (const k of ["kind", "url", "body", "occurredAt", "userEmail"] as const) if (m[k] && !path.test(m[k]!)) return `The ${k} path isn't valid.`;
  for (const v of Object.values(m.kindMap ?? {})) if (!(KINDS as readonly string[]).includes(v)) return `Kinds must be one of ${KINDS.join(", ")}.`;
  return null;
}

/** Applies a mapping to one event. Returns why it was skipped if a required field is missing. */
export function applyMapping(m: SourceMapping, event: unknown, now = new Date()): { ok: true; value: Mapped } | { ok: false; reason: string } {
  if (!event || typeof event !== "object" || Array.isArray(event)) return { ok: false, reason: "Each event must be a JSON object." };
  const externalId = str(readPath(event, m.externalId), 200);
  if (!externalId) return { ok: false, reason: `No value at "${m.externalId}" (the unique id).` };
  const title = str(readPath(event, m.title), 160);
  if (!title) return { ok: false, reason: `No value at "${m.title}" (the title).` };
  const rawKind = str(readPath(event, m.kind), 60);
  const mappedKind = (m.kindMap?.[rawKind] ?? rawKind).toLowerCase();
  const kind: Kind = (KINDS as readonly string[]).includes(mappedKind) ? (mappedKind as Kind) : (m.defaultKind ?? "progress");
  const url = str(readPath(event, m.url), 2000);
  const at = str(readPath(event, m.occurredAt), 40);
  const parsed = at ? new Date(/^\d{10}$/.test(at) ? Number(at) * 1000 : /^\d{13}$/.test(at) ? Number(at) : at) : now;
  const occurredAt = Number.isNaN(parsed.getTime()) || parsed.getTime() > now.getTime() + 86_400_000 ? now : parsed;
  const email = str(readPath(event, m.userEmail), 200).toLowerCase();
  return {
    ok: true,
    value: { externalId, title, kind, url: /^https?:\/\//.test(url) ? url : null, body: str(readPath(event, m.body), 4000) || null, occurredAt, userEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null },
  };
}

export const sourceSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
