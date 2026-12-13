/**
 * Linear rules (Task 29), pure and function-safe: webhook signatures, and normalizing Linear issues
 * into TrueZehn activity. Completed issues become Progress; nothing else from Linear is imported, so
 * the feed stays about finished work. Keys are stable, so backfill and webhooks insert once.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Linear-Signature is a hex HMAC-SHA256 of the raw body; webhookTimestamp must be within a minute. */
export function verifyLinearSignature(secret: string, rawBody: string, header: string | null, webhookTimestamp: unknown, now = Date.now()): boolean {
  if (!header || !/^[a-f0-9]{64}$/i.test(header)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const given = Buffer.from(header, "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  return typeof webhookTimestamp === "number" && Math.abs(now - webhookTimestamp) <= 60_000;
}

export type LinearUser = { id: string; name?: string | null; displayName?: string | null; email?: string | null };
export type LinearIssue = {
  id: string;
  identifier?: string | null;
  title?: string | null;
  description?: string | null;
  url?: string | null;
  completedAt?: string | null;
  canceledAt?: string | null;
  state?: { type?: string | null; name?: string | null } | null;
  assignee?: LinearUser | null;
  creator?: LinearUser | null;
  team?: { id?: string | null; key?: string | null; name?: string | null } | null;
  project?: { id?: string | null; name?: string | null } | null;
};

export type LinActivity = {
  key: string;
  kind: "progress";
  title: string;
  body: string | null;
  url: string | null;
  externalId: string;
  occurredAt: Date;
  userId: string | null;
  metadata: { linearUserId: string | null; linearUser: string | null; linearEmail: string | null; identifier: string | null; linearTeam: string | null; linearProject: string | null };
};

const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : null);

/** A completed (not canceled) issue becomes one Progress record, credited to its assignee (or creator). */
export function fromIssue(i: LinearIssue): LinActivity | null {
  if (!i?.id || !i.completedAt || i.canceledAt) return null;
  if (i.state?.type && i.state.type !== "completed") return null;
  const who = i.assignee ?? i.creator ?? null;
  const at = new Date(i.completedAt);
  if (Number.isNaN(at.getTime())) return null;
  return {
    key: `linear:issue:${i.id}:completed`,
    kind: "progress",
    title: clip(`Completed ${i.identifier ? `${i.identifier}: ` : ""}${i.title ?? "an issue"}`, 160)!,
    body: clip(i.description, 1000),
    url: i.url && /^https:\/\/linear\.app\//.test(i.url) ? i.url : null,
    externalId: i.id,
    occurredAt: at,
    userId: who?.id ?? null,
    metadata: { linearUserId: who?.id ?? null, linearUser: who?.displayName || who?.name || null, linearEmail: who?.email?.toLowerCase() ?? null, identifier: i.identifier ?? null, linearTeam: i.team?.name ?? null, linearProject: i.project?.name ?? null },
  };
}

export type LinearWebhook = { type?: string; action?: string; organizationId?: string; url?: string; data?: LinearIssue & { assigneeId?: string | null } };

/** Issue updates that completed the issue. Webhook data carries the issue as the GraphQL entity. */
export function fromWebhook(p: LinearWebhook): LinActivity[] {
  if (p.type !== "Issue" || (p.action !== "update" && p.action !== "create") || !p.data) return [];
  const assignee = p.data.assignee ?? (p.data.assigneeId ? { id: p.data.assigneeId } : null);
  const a = fromIssue({ ...p.data, assignee, url: p.data.url ?? p.url ?? null });
  return a ? [a] : [];
}

/** GraphQL for the backfill: completed issues since a date, 50 per page, newest first. */
export const COMPLETED_ISSUES_QUERY = `query Completed($since: DateTimeOrDuration!, $after: String) {
  issues(first: 50, after: $after, orderBy: updatedAt, filter: { completedAt: { gte: $since } }) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id identifier title description url completedAt canceledAt
      state { type name }
      assignee { id name displayName email }
      creator { id name displayName email }
      team { id key name }
      project { id name }
    }
  }
}`;

export const VIEWER_QUERY = `query { viewer { id name email } organization { id name urlKey } }`;
