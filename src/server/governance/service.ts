import "server-only";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { audit } from "@/server/audit";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { activities, aiUsage, askConversations, auditLogs, checkins, notifications, personalAccessTokens, recaps, session, user, workspaceMembers, workspaces } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { deleteShare } from "@/server/recaps/share-store";
import type { Actor } from "@/server/workspaces/service";
import { retentionCutoffs, RETENTION_CHOICES, RETENTION_KINDS, type Retention } from "./rules";
import { redact, workspaceTables } from "./tables";

/**
 * Governance (Task 34): workspace export, deletion, retention, access review and session
 * controls. Owners and admins only; every action is audited.
 */

const isOwnerOrAdmin = (a: Actor) => a.role === "owner" || a.role === "admin";
const MAX_ROWS = 50_000;

/** Every workspace row, secrets removed, as one JSON document (FR-073). */
export async function* exportWorkspace(actor: Actor): AsyncGenerator<string> {
  if (!isOwnerOrAdmin(actor)) throw new ForbiddenError("Only owners and admins can export the workspace.");
  const db = getDb();
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "workspace.exported", targetType: "workspace", targetId: actor.workspaceId });
  const { plans } = workspaceTables();
  yield `{"format":"truezehn-export/1","exported_at":${JSON.stringify(new Date().toISOString())},"workspace":${JSON.stringify(actor.workspaceSlug)},"note":"Secrets, tokens and password data are never included.","tables":{`;
  let first = true;
  for (const p of plans) {
    const cfg = getTableConfig(p.table);
    const col = (name: string) => sql.raw(`"${cfg.name}"."${name}"`);
    const where =
      p.how === "root"
        ? sql`${col("id")} = ${actor.workspaceId}`
        : p.how === "direct"
          ? sql`${col("workspace_id")} = ${actor.workspaceId}`
          : p.how === "parent"
            ? sql`${col(p.column)} in (select ${sql.raw(`"${p.parentColumn}"`)} from ${sql.raw(`"${p.parent}"`)} where "workspace_id" = ${actor.workspaceId})`
            : sql`false`;
    const rows = (await db.select().from(p.table as PgTable).where(where).limit(MAX_ROWS)) as Record<string, unknown>[];
    yield `${first ? "" : ","}${JSON.stringify(cfg.name)}:[`;
    yield rows.map((r) => JSON.stringify(redact(r, p.table))).join(",");
    yield "]";
    first = false;
  }
  yield "}}";
}

/** Deletes the workspace and everything in it (ON DELETE CASCADE, checked by a unit test). Owner only. */
export async function deleteWorkspace(actor: Actor, confirmSlug: string): Promise<void> {
  if (actor.role !== "owner") throw new ForbiddenError("Only the workspace owner can delete it.");
  if (confirmSlug.trim() !== actor.workspaceSlug) throw new ServiceError(`Type ${actor.workspaceSlug} to confirm.`, "confirm");
  const db = getDb();
  // Public recap links live in Blobs: remove them first so nothing stays readable.
  const shared = await db.select({ token: recaps.shareToken }).from(recaps).where(and(eq(recaps.workspaceId, actor.workspaceId), isNotNull(recaps.shareToken)));
  for (const s of shared) await deleteShare(s.token).catch(() => null);
  await audit(db, { actorId: actor.userId, action: "workspace.deleted", targetType: "workspace", targetId: actor.workspaceId, metadata: { slug: actor.workspaceSlug } });
  await db.delete(workspaces).where(eq(workspaces.id, actor.workspaceId));
}

// Retention -------------------------------------------------------------------------------------------

export async function getRetention(actor: Actor): Promise<Retention> {
  const [w] = await getDb().select({ r: workspaces.retention }).from(workspaces).where(eq(workspaces.id, actor.workspaceId)).limit(1);
  return w?.r ?? {};
}

export async function saveRetention(actor: Actor, input: Record<string, string>): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const r: Retention = {};
  for (const k of RETENTION_KINDS) {
    const n = Number(input[k] ?? 0);
    if ((RETENTION_CHOICES as readonly number[]).includes(n) && n > 0) r[k] = k === "audit" ? Math.max(n, 365) : n;
  }
  await getDb().update(workspaces).set({ retention: r, updatedAt: new Date() }).where(eq(workspaces.id, actor.workspaceId));
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "workspace.retention_changed", targetType: "workspace", targetId: actor.workspaceId, metadata: r });
}

/** Applied by maintenance.daily: deletes rows older than each workspace's retention. */
export async function applyRetention(now = new Date()): Promise<number> {
  const db = getDb();
  const rows = await db.select({ id: workspaces.id, r: workspaces.retention }).from(workspaces).where(sql`${workspaces.retention} <> '{}'::jsonb`);
  let removed = 0;
  for (const w of rows) {
    const c = retentionCutoffs(w.r, now);
    if (c.activity) removed += (await db.delete(activities).where(and(eq(activities.workspaceId, w.id), lt(activities.occurredAt, c.activity))).returning({ id: activities.id })).length;
    if (c.checkins) removed += (await db.delete(checkins).where(and(eq(checkins.workspaceId, w.id), lt(checkins.checkinDate, c.checkins.toISOString().slice(0, 10)))).returning({ id: checkins.id })).length;
    if (c.notifications) removed += (await db.delete(notifications).where(and(eq(notifications.workspaceId, w.id), lt(notifications.createdAt, c.notifications))).returning({ id: notifications.id })).length;
    if (c.ask) removed += (await db.delete(askConversations).where(and(eq(askConversations.workspaceId, w.id), lt(askConversations.updatedAt, c.ask))).returning({ id: askConversations.id })).length;
    if (c.aiUsage) removed += (await db.delete(aiUsage).where(and(eq(aiUsage.workspaceId, w.id), lt(aiUsage.createdAt, c.aiUsage))).returning({ id: aiUsage.id })).length;
    if (c.audit) removed += (await db.delete(auditLogs).where(and(eq(auditLogs.workspaceId, w.id), lt(auditLogs.createdAt, c.audit))).returning({ id: auditLogs.id })).length;
  }
  return removed;
}

// Access review and sessions --------------------------------------------------------------------------

export async function accessReview(actor: Actor) {
  if (!isOwnerOrAdmin(actor)) throw new ForbiddenError();
  const db = getDb();
  const members = await db
    .select({ memberId: workspaceMembers.id, userId: user.id, name: user.name, username: user.username, role: workspaceMembers.role, status: workspaceMembers.status, memberType: user.memberType, twoFactor: user.twoFactorEnabled, joined: workspaceMembers.joinedAt })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, actor.workspaceId))
    .orderBy(user.name)
    .limit(500);
  const userIds = members.map((m) => m.userId);
  const memberIds = members.map((m) => m.memberId);
  const [sessions, keys] = await Promise.all([
    userIds.length ? db.select({ userId: session.userId, n: count(), last: max(session.updatedAt) }).from(session).where(and(inArray(session.userId, userIds), gt(session.expiresAt, new Date()))).groupBy(session.userId) : Promise.resolve([]),
    memberIds.length ? db.select({ memberId: personalAccessTokens.memberId, n: count(), last: max(personalAccessTokens.lastUsedAt) }).from(personalAccessTokens).where(and(inArray(personalAccessTokens.memberId, memberIds), isNull(personalAccessTokens.revokedAt), gt(personalAccessTokens.expiresAt, new Date()))).groupBy(personalAccessTokens.memberId) : Promise.resolve([]),
  ]);
  return members.map((m) => {
    const s = sessions.find((x) => x.userId === m.userId);
    const k = keys.find((x) => x.memberId === m.memberId);
    return { ...m, sessions: s?.n ?? 0, lastSeen: s?.last ?? null, keys: k?.n ?? 0, keyLastUsed: k?.last ?? null };
  });
}

async function memberInWorkspace(actor: Actor, memberId: string) {
  if (!isOwnerOrAdmin(actor)) throw new ForbiddenError();
  const [m] = await getDb().select({ userId: workspaceMembers.userId, role: workspaceMembers.role }).from(workspaceMembers).where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, actor.workspaceId))).limit(1);
  if (!m) throw new ServiceError("That person isn't in this workspace.");
  if (m.role === "owner" && actor.role !== "owner") throw new ForbiddenError("Only the owner can do that to the owner.");
  return m;
}

/** Signs a person out everywhere (all their sessions, on every device). */
export async function signOutEverywhere(actor: Actor, memberId: string): Promise<number> {
  const m = await memberInWorkspace(actor, memberId);
  const gone = await getDb().delete(session).where(eq(session.userId, m.userId)).returning({ id: session.id });
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "member.signed_out_everywhere", targetType: "member", targetId: memberId, metadata: { sessions: gone.length } });
  return gone.length;
}

/** Revokes every key and token the person (or agent) has in this workspace. */
export async function revokeAllKeys(actor: Actor, memberId: string): Promise<number> {
  await memberInWorkspace(actor, memberId);
  const gone = await getDb().update(personalAccessTokens).set({ revokedAt: new Date() }).where(and(eq(personalAccessTokens.memberId, memberId), eq(personalAccessTokens.workspaceId, actor.workspaceId), isNull(personalAccessTokens.revokedAt))).returning({ id: personalAccessTokens.id, hash: personalAccessTokens.tokenHash, prefix: personalAccessTokens.prefix });
  // Agent tokens also live in the Blobs index used by the agent fast path.
  const { revokeTokenEntry } = await import("@/server/agents/store");
  for (const t of gone) await revokeTokenEntry(t.hash).catch(() => null);
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "member.keys_revoked", targetType: "member", targetId: memberId, metadata: { keys: gone.length } });
  return gone.length;
}

/** Audit log as CSV (enterprise audit export, FR-074). */
export async function auditCsv(actor: Actor): Promise<string> {
  assertCan(actor.role, "audit.view");
  const rows = await getDb()
    .select({ at: auditLogs.createdAt, action: auditLogs.action, actor: user.name, targetType: auditLogs.targetType, targetId: auditLogs.targetId, metadata: auditLogs.metadata })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.actorId))
    .where(eq(auditLogs.workspaceId, actor.workspaceId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(20_000);
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "string" ? v : v instanceof Date ? v.toISOString() : JSON.stringify(v);
    // Neutralise spreadsheet formulas and quote everything.
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  return ["at,action,actor,target_type,target_id,details", ...rows.map((r) => [r.at, r.action, r.actor, r.targetType, r.targetId, r.metadata].map(cell).join(","))].join("\n");
}
