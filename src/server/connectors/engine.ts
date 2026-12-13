/**
 * Connector engine (Tasks 30 and 31): tokens with refresh, history imports, buffered webhooks,
 * idempotent inserts, member mapping and daily upkeep, for every provider in the registry. Runs in
 * the Async Workloads function, so it avoids framework imports (FR-026: retries insert once).
 */
import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { and, desc, eq, gte, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { getDb } from "../db";
import { activities, integrationConnections, leavePeriods, memberIdentityLinks, syncRuns, user, workspaceMembers } from "../db/schema";
import { placeholderEmail } from "../auth/rules";
import { decrypt, encrypt } from "../github/crypto";
import { adminRecipients, notify } from "../notifications/emit";
import { getDeployContext } from "../platform/context";
import { appCreds, refresh } from "./oauth";
import { providerOf, PROVIDERS } from "./registry";
import { expectHandshake, listEvents, removeEvents } from "./store";
import type { ConnCtx, ExtItem, LeaveItem, ProviderDef, ProviderId, Tokens } from "./types";

type Connection = typeof integrationConnections.$inferSelect;
export const HISTORY_MONTHS = 12;

export type ConnectorEvent = { provider: ProviderId; connectionId?: string; kind?: "backfill" | "manual"; origin?: string; incremental?: boolean };

export async function sendConnectorEvent(name: "truezehn.connector.backfill" | "truezehn.connector.flush" | "truezehn.connector.upkeep", data: ConnectorEvent, delayUntil?: string) {
  return new AsyncWorkloadsClient().send(name, { data: { ...data, context: getDeployContext() }, ...(delayUntil ? { delayUntil } : {}) });
}

/** A labelled agent member ("Jira", "Asana", …) holding work from accounts nobody has mapped yet. */
export async function ensureBot(workspaceId: string, label: string): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(user.memberType, "agent"), eq(user.name, label)))
    .limit(1);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await db.insert(user).values({ id, name: label, email: placeholderEmail(id), emailIsPlaceholder: true, memberType: "agent" });
  const [m] = await db.insert(workspaceMembers).values({ workspaceId, userId: id, role: "read_only", title: `Integration (unmapped ${label} accounts)` }).returning({ id: workspaceMembers.id });
  return m.id;
}

/** True when the token expires within five minutes (or already has). Pure; exported for tests. */
export const needsRefresh = (t: Tokens, now = Date.now()) => Boolean(t.expiresAt && t.expiresAt - 5 * 60_000 <= now);

/** A valid access token, refreshing and storing the (possibly rotated) pair when near expiry. */
export async function tokenFor(conn: Connection, def: ProviderDef): Promise<string> {
  if (!conn.secrets) throw new Error(`${def.label} isn't connected.`);
  const t = JSON.parse(decrypt(conn.secrets)) as Tokens;
  if (!needsRefresh(t) || !def.oauth || !def.app) return t.accessToken;
  if (!t.refreshToken) throw new Error(`${def.label}'s sign-in expired. Reconnect ${def.label}.`);
  const creds = await appCreds(def.app);
  if (!creds) throw new Error(`The ${def.label} app isn't set up on this instance.`);
  const { tokens } = await refresh(def, creds, t.refreshToken);
  const next: Tokens = { ...tokens, refreshToken: tokens.refreshToken ?? t.refreshToken };
  await getDb().update(integrationConnections).set({ secrets: encrypt(JSON.stringify(next)) }).where(eq(integrationConnections.id, conn.id));
  return next.accessToken;
}

export async function ctxFor(conn: Connection, def: ProviderDef, since: Date): Promise<ConnCtx> {
  return { accessToken: await tokenFor(conn, def), accountId: conn.installationId, extra: conn.config.connector?.extra ?? {}, since };
}

/** External user id → member: explicit links, then a verified email that matches a member. */
async function userMap(workspaceId: string, provider: ProviderId, items: ExtItem[]): Promise<Map<string, string>> {
  const db = getDb();
  const links = await db.select({ id: memberIdentityLinks.externalLogin, memberId: memberIdentityLinks.memberId }).from(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, workspaceId), eq(memberIdentityLinks.provider, provider)));
  const map = new Map(links.map((l) => [l.id, l.memberId]));
  const byEmail = new Map<string, string>();
  for (const i of items) if (i.user.id && !map.has(i.user.id) && i.user.email) byEmail.set(i.user.email, i.user.id);
  if (byEmail.size) {
    const members = await db
      .select({ memberId: workspaceMembers.id, email: user.email })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human"), eq(user.emailVerified, true), eq(user.emailIsPlaceholder, false), inArray(sql`lower(${user.email})`, [...byEmail.keys()])));
    for (const m of members) {
      const ext = byEmail.get(m.email.toLowerCase());
      if (!ext) continue;
      map.set(ext, m.memberId);
      await db.insert(memberIdentityLinks).values({ workspaceId, provider, externalLogin: ext, memberId: m.memberId }).onConflictDoNothing();
    }
  }
  return map;
}

export async function ingest(conn: Connection, def: ProviderDef, items: ExtItem[]): Promise<{ inserted: number; skipped: number }> {
  if (!items.length) return { inserted: 0, skipped: 0 };
  const db = getDb();
  const map = await userMap(conn.workspaceId, def.id, items);
  const bot = conn.botMemberId ?? (await ensureBot(conn.workspaceId, def.label));
  let inserted = 0;
  for (let i = 0; i < items.length; i += 100) {
    const rows = await db
      .insert(activities)
      .values(
        items.slice(i, i + 100).map((a) => ({
          workspaceId: conn.workspaceId,
          actorMemberId: (a.user.id && map.get(a.user.id)) || bot,
          teamId: conn.teamId,
          source: def.id,
          externalId: a.externalId,
          url: a.url,
          kind: a.kind,
          title: a.title,
          body: a.body,
          // With a team picked, the provider's work stays inside that team.
          visibility: conn.teamId ? ("team" as const) : ("workspace" as const),
          occurredAt: a.occurredAt,
          idempotencyKey: a.key,
          metadata: { ...a.meta, extUserId: a.user.id, extUser: a.user.name, extEmail: a.user.email },
        })),
      )
      .onConflictDoNothing({ target: [activities.workspaceId, activities.idempotencyKey] })
      .returning({ id: activities.id });
    inserted += rows.length;
  }
  return { inserted, skipped: items.length - inserted };
}

async function loadConn(id: string): Promise<{ conn: Connection; def: ProviderDef } | null> {
  const [conn] = await getDb().select().from(integrationConnections).where(eq(integrationConnections.id, id)).limit(1);
  const def = conn ? providerOf(conn.provider) : undefined;
  return conn && def ? { conn, def } : null;
}

/** History import (12 months on connect; since the last sync for daily incremental runs). */
export async function backfill(e: ConnectorEvent): Promise<{ inserted: number; skipped: number }> {
  const found = e.connectionId ? await loadConn(e.connectionId) : null;
  if (!found) return { inserted: 0, skipped: 0 };
  const { conn, def } = found;
  const db = getDb();
  const [run] = await db.insert(syncRuns).values({ connectionId: conn.id, kind: e.kind ?? "backfill" }).returning({ id: syncRuns.id });
  try {
    const since = new Date();
    since.setUTCMonth(since.getUTCMonth() - HISTORY_MONTHS);
    const from = e.incremental && conn.lastSyncAt ? new Date(Math.max(since.getTime(), conn.lastSyncAt.getTime() - 86_400_000)) : since;
    const ctx = await ctxFor(conn, def, from);
    let total = { inserted: 0, skipped: 0 };
    for await (const batch of def.history(ctx)) {
      const r = await ingest(conn, def, batch);
      total = { inserted: total.inserted + r.inserted, skipped: total.skipped + r.skipped };
    }
    if (def.leave) {
      const r = await syncLeave(conn, def, await def.leave(ctx));
      total = { inserted: total.inserted + r.inserted, skipped: total.skipped + r.skipped };
    }
    let config = conn.config;
    if (def.afterConnect && e.origin) {
      const next = await def.afterConnect({ ...ctx, origin: e.origin, connectionId: conn.id, config: conn.config.connector ?? {}, expectHandshake }).catch((err) => {
        console.error(`${def.id} webhooks not registered`, err instanceof Error ? err.message : err);
        return conn.config.connector ?? {};
      });
      config = { ...conn.config, connector: { ...(conn.config.connector ?? {}), ...next } };
    }
    await db.update(integrationConnections).set({ lastSyncAt: new Date(), status: "active", lastError: null, config }).where(eq(integrationConnections.id, conn.id));
    await db.update(syncRuns).set({ status: "ok", ...total, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    return total;
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    await db.update(integrationConnections).set({ status: "error", lastError: message }).where(eq(integrationConnections.id, conn.id));
    await db.update(syncRuns).set({ status: "error", error: message, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    await notify({ workspaceId: conn.workspaceId, recipients: await adminRecipients(conn.workspaceId), type: "integration.problem", title: `${def.label} sync failed`, body: message.slice(0, 200), path: "/integrations", dedupeKey: `integration:${conn.id}:${new Date().toISOString().slice(0, 10)}` }).catch(() => 0);
    throw err;
  }
}

/** Buffered webhook deliveries for one provider, per connection, then cleared. */
export async function flush(provider: ProviderId): Promise<{ deliveries: number; inserted: number }> {
  const def = PROVIDERS[provider];
  const buffered = await listEvents(provider);
  if (!buffered.length || !def.webhook) return { deliveries: buffered.length, inserted: 0 };
  const db = getDb();
  const direct = buffered.map((b) => b.event.accountId).filter((a): a is string => Boolean(a?.startsWith("conn:"))).map((a) => a.slice(5));
  const accounts = buffered.map((b) => b.event.accountId).filter((a): a is string => Boolean(a && !a.startsWith("conn:")));
  const conns = [
    ...(direct.length ? await db.select().from(integrationConnections).where(and(eq(integrationConnections.provider, provider), inArray(integrationConnections.id, [...new Set(direct)]))) : []),
    ...(accounts.length ? await db.select().from(integrationConnections).where(and(eq(integrationConnections.provider, provider), inArray(integrationConnections.installationId, [...new Set(accounts)]))) : []),
  ];
  let inserted = 0;
  for (const conn of conns) {
    if (conn.status !== "active" && conn.lastError?.includes("Reconnect")) continue;
    const mine = buffered.filter((b) => b.event.accountId === `conn:${conn.id}` || b.event.accountId === conn.installationId);
    if (!mine.length) continue;
    const [run] = await db.insert(syncRuns).values({ connectionId: conn.id, kind: "webhooks" }).returning({ id: syncRuns.id });
    try {
      const items = await def.webhook.items(mine.map((m) => m.event.payload), await ctxFor(conn, def, new Date(0)));
      const r = await ingest(conn, def, items);
      inserted += r.inserted;
      await db.update(syncRuns).set({ status: "ok", ...r, finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
      await db.update(integrationConnections).set({ lastSyncAt: new Date() }).where(eq(integrationConnections.id, conn.id));
    } catch (err) {
      await db.update(syncRuns).set({ status: "error", error: (err instanceof Error ? err.message : String(err)).slice(0, 300), finishedAt: new Date() }).where(eq(syncRuns.id, run.id));
    }
  }
  await removeEvents(buffered.map((b) => b.key));
  return { deliveries: buffered.length, inserted };
}

/** Daily upkeep for one connection: refresh expiring webhooks (Jira, 30 days) and keep tokens fresh. */
export async function upkeep(e: ConnectorEvent): Promise<string> {
  const found = e.connectionId ? await loadConn(e.connectionId) : null;
  if (!found) return "gone";
  const { conn, def } = found;
  const ctx = await ctxFor(conn, def, new Date());
  const registered = Array.isArray(conn.config.connector?.webhookIds) && (conn.config.connector.webhookIds as unknown[]).length > 0;
  if (def.daily?.refreshWebhooks && def.afterConnect && registered) {
    const at = conn.config.connector?.webhooksRefreshedAt;
    // Refresh weekly: well inside Jira's 30-day expiry, and tolerant of a few missed days.
    if (!at || Date.now() - Date.parse(String(at)) > 7 * 86_400_000) {
      const next = await def.afterConnect({ ...ctx, origin: e.origin ?? "", connectionId: conn.id, config: conn.config.connector ?? {}, expectHandshake });
      await getDb().update(integrationConnections).set({ config: { ...conn.config, connector: { ...(conn.config.connector ?? {}), ...next } } }).where(eq(integrationConnections.id, conn.id));
      return "webhooks refreshed";
    }
  }
  return "ok";
}

/** Connections due for daily work (called from maintenance.daily, which sends one event each). */
export async function dailyWork(): Promise<{ provider: ProviderId; connectionId: string; incremental: boolean; upkeep: boolean }[]> {
  const rows = await getDb().select({ id: integrationConnections.id, provider: integrationConnections.provider }).from(integrationConnections).where(isNotNull(integrationConnections.secrets));
  return rows.flatMap((r) => {
    const def = providerOf(r.provider);
    return def ? [{ provider: def.id, connectionId: r.id, incremental: Boolean(def.daily?.incremental), upkeep: Boolean(def.daily?.refreshWebhooks) }] : [];
  });
}

export async function reattribute(workspaceId: string, provider: ProviderId, extUserId: string, toMemberId: string): Promise<number> {
  const rows = await getDb()
    .update(activities)
    .set({ actorMemberId: toMemberId })
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.source, provider), sql`${activities.metadata}->>'extUserId' = ${extUserId}`))
    .returning({ id: activities.id });
  return rows.length;
}

export async function seenUsers(workspaceId: string, provider: ProviderId): Promise<{ id: string; name: string; n: number }[]> {
  const rows = await getDb()
    .select({ id: sql<string>`${activities.metadata}->>'extUserId'`, name: sql<string | null>`max(${activities.metadata}->>'extUser')`, n: sql<number>`count(*)::int` })
    .from(activities)
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.source, provider), isNotNull(sql`${activities.metadata}->>'extUserId'`)))
    .groupBy(sql`${activities.metadata}->>'extUserId'`)
    .orderBy(desc(sql`count(*)`))
    .limit(50);
  return rows.filter((r) => r.id).map((r) => ({ id: r.id, name: r.name ?? `${PROVIDERS[provider].label} user`, n: r.n }));
}

/**
 * Calendar time off becomes leave for the person who connected the calendar (Task 31), so the
 * check-in skip rules (on_leave) apply. Events removed or no longer time off are removed too.
 */
export async function syncLeave(conn: Connection, def: ProviderDef, items: LeaveItem[]): Promise<{ inserted: number; skipped: number }> {
  const memberId = conn.provider.split(":")[1];
  if (!def.personal || !memberId) return { inserted: 0, skipped: 0 };
  const db = getDb();
  let inserted = 0;
  for (const l of items.slice(0, 500)) {
    const rows = await db
      .insert(leavePeriods)
      .values({ workspaceId: conn.workspaceId, memberId, startsOn: l.startsOn, endsOn: l.endsOn, note: l.note, source: def.id, externalId: l.externalId })
      .onConflictDoUpdate({ target: [leavePeriods.memberId, leavePeriods.source, leavePeriods.externalId], set: { startsOn: l.startsOn, endsOn: l.endsOn, note: l.note } })
      .returning({ id: leavePeriods.id });
    inserted += rows.length;
  }
  const windowStart = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const keep = items.map((l) => l.externalId);
  await db.delete(leavePeriods).where(and(eq(leavePeriods.memberId, memberId), eq(leavePeriods.source, def.id), gte(leavePeriods.endsOn, windowStart), keep.length ? notInArray(leavePeriods.externalId, keep) : undefined));
  return { inserted, skipped: 0 };
}