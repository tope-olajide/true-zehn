/**
 * Linear sync engine (Task 29): 12-month backfill of completed issues and buffered webhooks. Runs in
 * the Async Workloads function, so it avoids framework imports. Inserts are idempotent on the
 * activity key, so retries and overlaps between backfill and webhooks insert once (FR-026).
 */
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { activities, integrationConnections, memberIdentityLinks, syncRuns, user, workspaceMembers } from "../db/schema";
import { placeholderEmail } from "../auth/rules";
import { decrypt, encrypt } from "../github/crypto";
import { adminRecipients, notify } from "../notifications/emit";
import { getLinearApp, linearQuery, refreshTokens, type LinearTokens } from "./api";
import { COMPLETED_ISSUES_QUERY, fromIssue, fromWebhook, type LinActivity, type LinearIssue } from "./normalize";
import { listLinearBuffered, removeLinearBuffered } from "./store";

type Connection = typeof integrationConnections.$inferSelect;
export const LINEAR_BACKFILL_MONTHS = 12;
const MAX_PAGES = 20;

/** A labelled "Linear" agent member that holds work from Linear people nobody has mapped yet. */
export async function ensureLinearBot(workspaceId: string): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(user.memberType, "agent"), eq(user.name, "Linear")))
    .limit(1);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db.insert(user).values({ id, name: "Linear", email: placeholderEmail(id), emailIsPlaceholder: true, memberType: "agent" });
  const [m] = await db.insert(workspaceMembers).values({ workspaceId, userId: id, role: "read_only", title: "Integration (unmapped Linear accounts)" }).returning({ id: workspaceMembers.id });
  return m.id;
}

/** A valid access token for the connection, refreshing (and storing the rotated pair) when near expiry. */
export async function tokenFor(conn: Connection): Promise<string> {
  if (!conn.secrets) throw new Error("Linear isn't connected.");
  const t = JSON.parse(decrypt(conn.secrets)) as LinearTokens;
  if (!t.expiresAt || t.expiresAt - 5 * 60_000 > Date.now()) return t.accessToken;
  if (!t.refreshToken) throw new Error("Linear's sign-in expired. Reconnect Linear.");
  const app = await getLinearApp();
  if (!app) throw new Error("The Linear app isn't set up on this instance.");
  const fresh = await refreshTokens(app, t.refreshToken);
  const next: LinearTokens = { ...fresh, refreshToken: fresh.refreshToken ?? t.refreshToken };
  await getDb().update(integrationConnections).set({ secrets: encrypt(JSON.stringify(next)) }).where(eq(integrationConnections.id, conn.id));
  return next.accessToken;
}

/** Linear user id → member: explicit links first, then a verified email that matches a member. */
async function userMap(workspaceId: string, items: LinActivity[]): Promise<Map<string, string>> {
  const db = getDb();
  const links = await db
    .select({ id: memberIdentityLinks.externalLogin, memberId: memberIdentityLinks.memberId })
    .from(memberIdentityLinks)
    .where(and(eq(memberIdentityLinks.workspaceId, workspaceId), eq(memberIdentityLinks.provider, "linear")));
  const map = new Map(links.map((l) => [l.id, l.memberId]));
  const byEmail = new Map<string, string>();
  for (const i of items) if (i.userId && !map.has(i.userId) && i.metadata.linearEmail) byEmail.set(i.metadata.linearEmail, i.userId);
  if (byEmail.size) {
    const members = await db
      .select({ memberId: workspaceMembers.id, email: user.email })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human"), eq(user.emailVerified, true), eq(user.emailIsPlaceholder, false), inArray(sql`lower(${user.email})`, [...byEmail.keys()])));
    for (const m of members) {
      const linearId = byEmail.get(m.email.toLowerCase());
      if (!linearId) continue;
      map.set(linearId, m.memberId);
      await db.insert(memberIdentityLinks).values({ workspaceId, provider: "linear", externalLogin: linearId, memberId: m.memberId }).onConflictDoNothing();
    }
  }
  return map;
}

export async function ingestLinear(conn: Connection, items: LinActivity[]): Promise<{ inserted: number; skipped: number }> {
  if (!items.length) return { inserted: 0, skipped: 0 };
  const db = getDb();
  const map = await userMap(conn.workspaceId, items);
  const bot = conn.botMemberId ?? (await ensureLinearBot(conn.workspaceId));
  let inserted = 0;
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    const rows = await db
      .insert(activities)
      .values(
        chunk.map((a) => ({
          workspaceId: conn.workspaceId,
          actorMemberId: (a.userId && map.get(a.userId)) || bot,
          teamId: conn.teamId,
          source: "linear",
          externalId: a.externalId,
          url: a.url,
          kind: a.kind,
          title: a.title,
          body: a.body,
          // With a team picked, Linear work stays inside that team (Linear private teams included).
          visibility: conn.teamId ? ("team" as const) : ("workspace" as const),
          occurredAt: a.occurredAt,
          idempotencyKey: a.key,
          metadata: a.metadata,
        })),
      )
      .onConflictDoNothing({ target: [activities.workspaceId, activities.idempotencyKey] })
      .returning({ id: activities.id });
    inserted += rows.length;
  }
  return { inserted, skipped: items.length - inserted };
}

export async function linearBackfill(connectionId: string, kind: "backfill" | "manual" = "backfill"): Promise<{ inserted: number; skipped: number }> {
  const db = getDb();
  const [conn] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.id, connectionId), eq(integrationConnections.provider, "linear"))).limit(1);
  if (!conn) return { inserted: 0, skipped: 0 };
  const [run] = await db.insert(syncRuns).values({ connectionId, kind }).returning({ id: syncRuns.id });
  try {
    const token = await tokenFor(conn);
    const since = new Date();
    since.setUTCMonth(since.getUTCMonth() - LINEAR_BACKFILL_MONTHS);
    const items: LinActivity[] = [];
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      type Page = { issues: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: LinearIssue[] } };
      const data: Page = await linearQuery<Page>(token, COMPLETED_ISSUES_QUERY, { since: since.toISOString(), after });
      for (const n of data.issues.nodes) {
        const a = fromIssue(n);
        if (a && a.occurredAt >= since) items.push(a);
      }
      if (!data.issues.pageInfo.hasNextPage || !data.issues.pageInfo.endCursor) break;
      after = data.issues.pageInfo.endCursor;
    }
    const total = await ingestLinear(conn, items);
    await db.update(integrationConnections).set({ lastSyncAt: new Date(), status: "active", lastError: null }).where(eq(integrationConnections.id, connectionId));
    await db.update(syncRuns).set({ status: "ok", ...total, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    return total;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(integrationConnections).set({ status: "error", lastError: message.slice(0, 300) }).where(eq(integrationConnections.id, connectionId));
    await db.update(syncRuns).set({ status: "error", error: message.slice(0, 300), finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    await notify({ workspaceId: conn.workspaceId, recipients: await adminRecipients(conn.workspaceId), type: "integration.problem", title: "Linear sync failed", body: message.slice(0, 200), path: "/integrations", dedupeKey: `integration:${conn.id}:${new Date().toISOString().slice(0, 10)}` }).catch(() => 0);
    throw e;
  }
}

/** Processes buffered Linear deliveries per organization in one database session, then clears them. */
export async function flushLinear(): Promise<{ deliveries: number; inserted: number }> {
  const buffered = await listLinearBuffered();
  if (!buffered.length) return { deliveries: 0, inserted: 0 };
  const db = getDb();
  const orgs = [...new Set(buffered.map((b) => b.delivery.organizationId).filter(Boolean) as string[])];
  const conns = orgs.length ? await db.select().from(integrationConnections).where(and(eq(integrationConnections.provider, "linear"), inArray(integrationConnections.installationId, orgs))) : [];
  let inserted = 0;
  for (const conn of conns) {
    const mine = buffered.filter((b) => b.delivery.organizationId === conn.installationId);
    if (mine.some((b) => b.delivery.payload.type === "OAuthApp" && b.delivery.payload.action === "revoked")) {
      await db.update(integrationConnections).set({ status: "error", lastError: "Linear access was revoked. Reconnect to resume syncing." }).where(eq(integrationConnections.id, conn.id));
      continue;
    }
    const items = mine.flatMap((b) => fromWebhook(b.delivery.payload));
    const [run] = await db.insert(syncRuns).values({ connectionId: conn.id, kind: "webhooks" }).returning({ id: syncRuns.id });
    const r = await ingestLinear(conn, items);
    inserted += r.inserted;
    await db.update(syncRuns).set({ status: "ok", ...r, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    await db.update(integrationConnections).set({ lastSyncAt: new Date() }).where(eq(integrationConnections.id, conn.id));
  }
  await removeLinearBuffered(buffered.map((b) => b.key));
  return { deliveries: buffered.length, inserted };
}

/** Moves existing Linear activity after a Linear person is mapped (or unmapped). */
export async function reattributeLinear(workspaceId: string, linearUserId: string, toMemberId: string): Promise<number> {
  const rows = await getDb()
    .update(activities)
    .set({ actorMemberId: toMemberId })
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.source, "linear"), sql`${activities.metadata}->>'linearUserId' = ${linearUserId}`))
    .returning({ id: activities.id });
  return rows.length;
}

/** Linear people seen in this workspace's Linear activity, most active first (for member mapping). */
export async function seenLinearUsers(workspaceId: string): Promise<{ id: string; name: string; n: number }[]> {
  const rows = await getDb()
    .select({ id: sql<string>`${activities.metadata}->>'linearUserId'`, name: sql<string>`max(${activities.metadata}->>'linearUser')`, n: sql<number>`count(*)::int` })
    .from(activities)
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.source, "linear"), isNotNull(sql`${activities.metadata}->>'linearUserId'`)))
    .groupBy(sql`${activities.metadata}->>'linearUserId'`)
    .orderBy(desc(sql`count(*)`))
    .limit(50);
  return rows.filter((r) => r.id).map((r) => ({ ...r, name: r.name ?? "Linear user" }));
}
