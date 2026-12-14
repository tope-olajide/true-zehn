/**
 * GitHub sync engine (backfill + buffered webhooks). Runs in the Async Workloads function, so it
 * avoids framework imports. Every write is idempotent on the activity key (FR-026).
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../db";
import { activities, integrationConnections, memberIdentityLinks, syncRuns, user, workspaceMembers } from "../db/schema";
import { placeholderEmail } from "../auth/rules";
import { gh, installationRepos, installationToken } from "./api";
import { fromIssue, fromPullRequest, fromRelease, fromWebhook, type GhActivity } from "./normalize";
import { listBuffered, removeBuffered } from "./store";
import { adminRecipients, notify } from "../notifications/emit";

type Connection = typeof integrationConnections.$inferSelect;

export const BACKFILL_MONTHS = 12;
const MAX_PAGES = 5;

/** A labelled "GitHub" agent member that holds work from GitHub accounts nobody has mapped yet. */
export async function ensureBotMember(workspaceId: string): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(user.memberType, "agent"), eq(user.name, "GitHub")))
    .limit(1);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db.insert(user).values({ id, name: "GitHub", email: placeholderEmail(id), emailIsPlaceholder: true, memberType: "agent" });
  const [m] = await db.insert(workspaceMembers).values({ workspaceId, userId: id, role: "read_only", title: "Integration (unmapped GitHub accounts)" }).returning({ id: workspaceMembers.id });
  return m.id;
}

async function loginMap(workspaceId: string): Promise<Map<string, string>> {
  const rows = await getDb()
    .select({ login: memberIdentityLinks.externalLogin, memberId: memberIdentityLinks.memberId })
    .from(memberIdentityLinks)
    .where(and(eq(memberIdentityLinks.workspaceId, workspaceId), eq(memberIdentityLinks.provider, "github")));
  return new Map(rows.map((r) => [r.login.toLowerCase(), r.memberId]));
}

/** Inserts normalized activity for one connection. Returns how many rows were new. */
export async function ingest(conn: Connection, items: GhActivity[]): Promise<{ inserted: number; skipped: number }> {
  if (!items.length) return { inserted: 0, skipped: 0 };
  const db = getDb();
  const repos = new Map(conn.repos.map((r) => [r.fullName.toLowerCase(), r]));
  const map = await loginMap(conn.workspaceId);
  const bot = conn.botMemberId ?? (await ensureBotMember(conn.workspaceId));
  const relevant = items.filter((i) => repos.has(i.repo.toLowerCase()));
  let inserted = 0;
  for (let i = 0; i < relevant.length; i += 100) {
    const chunk = relevant.slice(i, i + 100);
    const rows = await db
      .insert(activities)
      .values(
        chunk.map((a) => {
          const repo = repos.get(a.repo.toLowerCase());
          // Private repositories stay inside the connected team when there is one.
          const teamScoped = repo?.private && conn.teamId;
          return {
            workspaceId: conn.workspaceId,
            actorMemberId: map.get(a.login.toLowerCase()) ?? bot,
            teamId: conn.teamId,
            source: "github",
            externalId: a.externalId,
            url: a.url,
            kind: a.kind,
            title: a.title,
            body: a.body,
            visibility: teamScoped ? ("team" as const) : ("workspace" as const),
            occurredAt: a.occurredAt,
            idempotencyKey: a.key,
            metadata: a.metadata,
          };
        }),
      )
      .onConflictDoNothing({ target: [activities.workspaceId, activities.idempotencyKey] })
      .returning({ id: activities.id });
    inserted += rows.length;
  }
  return { inserted, skipped: items.length - inserted };
}

async function paged<T>(first: string, auth: string, keep: (t: T) => boolean): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const sep = first.includes("?") ? "&" : "?";
    const batch = await gh<T[]>(`${first}${sep}per_page=100&page=${page}`, auth);
    const kept = batch.filter(keep);
    out.push(...kept);
    if (batch.length < 100 || kept.length < batch.length) break;
  }
  return out;
}

/** 12-month backfill for every repository on the installation (also used by Sync now). */
export async function backfill(connectionId: string, kind: "backfill" | "manual" = "backfill"): Promise<{ inserted: number; skipped: number }> {
  const db = getDb();
  const [conn] = await db.select().from(integrationConnections).where(eq(integrationConnections.id, connectionId)).limit(1);
  if (!conn) return { inserted: 0, skipped: 0 };
  const [run] = await db.insert(syncRuns).values({ connectionId, kind }).returning({ id: syncRuns.id });
  try {
    const repos = await installationRepos(conn.installationId);
    await db.update(integrationConnections).set({ repos }).where(eq(integrationConnections.id, connectionId));
    const fresh = { ...conn, repos };
    const token = `token ${await installationToken(conn.installationId)}`;
    const since = new Date();
    since.setUTCMonth(since.getUTCMonth() - BACKFILL_MONTHS);
    const sinceIso = since.toISOString();
    let total = { inserted: 0, skipped: 0 };
    for (const repo of repos) {
      type Pr = Parameters<typeof fromPullRequest>[0] & { updated_at: string };
      type Rel = Parameters<typeof fromRelease>[0] & { created_at: string };
      const [prs, releases, issues] = await Promise.all([
        paged<Pr>(`/repos/${repo.fullName}/pulls?state=all&sort=updated&direction=desc`, token, (p) => p.updated_at >= sinceIso),
        paged<Rel>(`/repos/${repo.fullName}/releases`, token, (r) => (r.published_at ?? r.created_at) >= sinceIso),
        paged<Parameters<typeof fromIssue>[0]>(`/repos/${repo.fullName}/issues?state=closed&since=${encodeURIComponent(sinceIso)}`, token, () => true),
      ]);
      const items = [
        ...prs.flatMap((p) => fromPullRequest(p, repo.fullName)),
        ...releases.flatMap((r) => fromRelease(r, repo.fullName)),
        ...issues.flatMap((i) => fromIssue(i, repo.fullName)),
      ].filter((a) => a.occurredAt >= since);
      const r = await ingest(fresh, items);
      total = { inserted: total.inserted + r.inserted, skipped: total.skipped + r.skipped };
    }
    await db.update(integrationConnections).set({ lastSyncAt: new Date(), status: "active", lastError: null }).where(eq(integrationConnections.id, connectionId));
    await db.update(syncRuns).set({ status: "ok", ...total, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    return total;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(integrationConnections).set({ status: "error", lastError: message.slice(0, 300) }).where(eq(integrationConnections.id, connectionId));
    await db.update(syncRuns).set({ status: "error", error: message.slice(0, 300), finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    await notify({ workspaceId: conn.workspaceId, recipients: await adminRecipients(conn.workspaceId), type: "integration.problem", title: "GitHub sync failed", body: message.slice(0, 200), path: "/integrations", dedupeKey: `integration:${conn.id}:${new Date().toISOString().slice(0, 10)}` }).catch(() => 0);
    throw e;
  }
}

/** Processes buffered webhook deliveries in one database session, then clears them. */
export async function flushWebhooks(): Promise<{ deliveries: number; inserted: number }> {
  const buffered = await listBuffered();
  if (!buffered.length) return { deliveries: 0, inserted: 0 };
  const db = getDb();
  const installs = [...new Set(buffered.map((b) => b.delivery.installationId).filter(Boolean) as string[])];
  const conns = installs.length ? await db.select().from(integrationConnections).where(and(eq(integrationConnections.provider, "github"), inArray(integrationConnections.installationId, installs))) : [];
  let inserted = 0;
  for (const conn of conns) {
    const mine = buffered.filter((b) => b.delivery.installationId === conn.installationId);
    if (mine.some((b) => b.delivery.event === "installation" && b.delivery.payload.action === "deleted")) {
      await db.update(integrationConnections).set({ status: "error", lastError: "The GitHub App was uninstalled. Reconnect to resume syncing." }).where(eq(integrationConnections.id, conn.id));
      continue;
    }
    const items = mine.flatMap((b) => fromWebhook(b.delivery.event, b.delivery.payload));
    const [run] = await db.insert(syncRuns).values({ connectionId: conn.id, kind: "webhooks" }).returning({ id: syncRuns.id });
    const r = await ingest(conn, items);
    inserted += r.inserted;
    await db.update(syncRuns).set({ status: "ok", ...r, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    await db.update(integrationConnections).set({ lastSyncAt: new Date() }).where(eq(integrationConnections.id, conn.id));
  }
  // Deliveries for installations no workspace has connected are dropped with the rest.
  await removeBuffered(buffered.map((b) => b.key));
  return { deliveries: buffered.length, inserted };
}

/** Re-attributes existing GitHub activity after a login is mapped (or unmapped) to a member. */
export async function reattribute(workspaceId: string, login: string, toMemberId: string): Promise<number> {
  const rows = await getDb()
    .update(activities)
    .set({ actorMemberId: toMemberId })
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.source, "github"), sql`lower(${activities.metadata}->>'githubLogin') = ${login.toLowerCase()}`))
    .returning({ id: activities.id });
  return rows.length;
}

/** GitHub logins seen in this workspace's GitHub activity, most active first (for member mapping). */
export async function seenLogins(workspaceId: string): Promise<{ login: string; n: number }[]> {
  const rows = await getDb()
    .select({ login: sql<string>`${activities.metadata}->>'githubLogin'`, n: sql<number>`count(*)::int` })
    .from(activities)
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.source, "github")))
    .groupBy(sql`${activities.metadata}->>'githubLogin'`)
    .orderBy(desc(sql`count(*)`))
    .limit(50);
  return rows.filter((r) => r.login);
}
