/**
 * Writes agent check-ins and activity (FR-099). Function-safe (relative imports only), used by
 * the buffered flush and by ?immediate=true. Teams, projects and people are resolved only inside
 * the token's own workspace, and the agent must be on a team to post to it.
 */
import { and, eq, like, notInArray } from "drizzle-orm";
import { getDb } from "../db";
import { activities, checkins, personalAccessTokens, projects, teamMembers, teams, user, workspaceMembers } from "../db/schema";
import { parsePlanLines, routeBlockers } from "../checkins/rules";
import { notifyForActivity } from "../notifications/emit";
import { emitEvent } from "../api/webhooks";
import { agentActivitySchema, agentCheckinSchema, type TokenEntry } from "./rules";
import { listAgentCalls, removeAgentCalls } from "./store";

export class AgentInputError extends Error {}

async function memberActive(entry: TokenEntry): Promise<boolean> {
  const [m] = await getDb()
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.id, entry.memberId), eq(workspaceMembers.workspaceId, entry.workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "agent")))
    .limit(1);
  return Boolean(m);
}

async function teamFor(entry: TokenEntry, slug: string | undefined): Promise<string | null> {
  if (!slug) return null;
  const [t] = await getDb()
    .select({ id: teams.id })
    .from(teams)
    .innerJoin(teamMembers, and(eq(teamMembers.teamId, teams.id), eq(teamMembers.memberId, entry.memberId)))
    .where(and(eq(teams.workspaceId, entry.workspaceId), eq(teams.slug, slug)))
    .limit(1);
  if (!t) throw new AgentInputError(`The agent isn't on a team called "${slug}". Add it to the team first.`);
  return t.id;
}

async function memberByUsername(entry: TokenEntry, username: string): Promise<string | null> {
  const [m] = await getDb()
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, entry.workspaceId), eq(workspaceMembers.status, "active"), eq(user.username, username)))
    .limit(1);
  return m?.id ?? null;
}

export async function writeAgentCheckin(entry: TokenEntry, raw: unknown): Promise<{ checkinId: string }> {
  const p = agentCheckinSchema.parse(raw);
  if (!(await memberActive(entry))) throw new AgentInputError("This agent is disabled or no longer in the workspace.");
  const teamId = await teamFor(entry, p.team);
  const blockers = await Promise.all((p.blockers ?? []).map(async (b) => ({ text: b.text, waitingOnMemberId: b.waitingOn ? await memberByUsername(entry, b.waitingOn) : null })));
  const date = p.date ?? new Date().toISOString().slice(0, 10);
  const visibility = teamId ? (p.visibility ?? "team") : "workspace";
  const db = getDb();
  return db.transaction(async (tx) => {
    const values = {
      workspaceId: entry.workspaceId,
      memberId: entry.memberId,
      teamId,
      checkinDate: date,
      status: "submitted" as const,
      progress: p.progress ?? null,
      plan: p.plan ?? null,
      blockers,
      learning: p.learning ?? null,
      visibility,
      submittedAt: new Date(),
      updatedAt: new Date(),
    };
    const [row] = await tx.insert(checkins).values(values).onConflictDoUpdate({ target: [checkins.memberId, checkins.checkinDate], set: values }).returning({ id: checkins.id });
    // Same routing as human check-ins: blockers to briefs, plan to What's next, progress to What moved.
    const prefix = `checkin:${row.id}:`;
    const wanted: { key: string; kind: "blocker" | "plan" | "progress"; title: string; body: string | null; assigneeMemberId: string | null }[] = routeBlockers(row.id, blockers).map((b) => ({ ...b, kind: "blocker" as const }));
    const plan = parsePlanLines(values.plan);
    if (plan.length) wanted.push({ key: `${prefix}plan`, kind: "plan", title: plan.length > 1 ? `${plan[0]} (+${plan.length - 1} more)` : plan[0], body: plan.map((x) => `• ${x}`).join("\n"), assigneeMemberId: null });
    const first = values.progress?.split(/\r?\n/).find((l) => l.trim())?.trim();
    if (first) wanted.push({ key: `${prefix}progress`, kind: "progress", title: first.slice(0, 160), body: values.progress, assigneeMemberId: null });
    const keys = wanted.map((w) => w.key);
    await tx.delete(activities).where(and(eq(activities.workspaceId, entry.workspaceId), like(activities.idempotencyKey, `${prefix}%`), keys.length ? notInArray(activities.idempotencyKey, keys) : undefined));
    for (const w of wanted) {
      const set = { kind: w.kind, title: w.title, body: w.body, teamId, visibility, assigneeMemberId: w.assigneeMemberId };
      await tx
        .insert(activities)
        .values({ workspaceId: entry.workspaceId, actorMemberId: entry.memberId, source: "agent", externalId: row.id, idempotencyKey: w.key, ...set })
        .onConflictDoUpdate({ target: [activities.workspaceId, activities.idempotencyKey], set });
    }
    return { checkinId: row.id };
  }).then(async (r) => {
    await notifyCheckinBlockersFn(entry.workspaceId, r.checkinId);
    return r;
  });
}

async function agentName(memberId: string): Promise<string> {
  const [u] = await getDb().select({ name: user.name }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.id, memberId)).limit(1);
  return u?.name ?? "An agent";
}

async function notifyCheckinBlockersFn(workspaceId: string, checkinId: string) {
  const rows = await getDb()
    .select({ id: activities.id, title: activities.title, actorMemberId: activities.actorMemberId, teamId: activities.teamId, visibility: activities.visibility, assigneeMemberId: activities.assigneeMemberId })
    .from(activities)
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.externalId, checkinId), eq(activities.kind, "blocker")));
  for (const r of rows) await notifyForActivity({ ...r, workspaceId, kind: "blocker", actorName: await agentName(r.actorMemberId), actorIsAgent: true });
}

export async function writeAgentActivity(entry: TokenEntry, raw: unknown): Promise<{ duplicate: boolean }> {
  const p = agentActivitySchema.parse(raw);
  if (!(await memberActive(entry))) throw new AgentInputError("This agent is disabled or no longer in the workspace.");
  const teamId = await teamFor(entry, p.team);
  let projectId: string | null = null;
  if (p.project) {
    const [pr] = await getDb().select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, entry.workspaceId), eq(projects.slug, p.project))).limit(1);
    if (!pr) throw new AgentInputError(`No project called "${p.project}".`);
    projectId = pr.id;
  }
  const rows = await getDb()
    .insert(activities)
    .values({
      workspaceId: entry.workspaceId,
      actorMemberId: entry.memberId,
      teamId,
      projectId,
      source: "agent",
      externalId: p.id,
      url: p.url ?? null,
      kind: p.kind,
      title: p.title,
      body: p.body ?? null,
      visibility: teamId ? (p.visibility ?? "team") : "workspace",
      occurredAt: p.occurredAt ? new Date(p.occurredAt) : new Date(),
      idempotencyKey: `agent:${entry.memberId}:${p.id}`,
    })
    .onConflictDoNothing({ target: [activities.workspaceId, activities.idempotencyKey] })
    .returning({ id: activities.id });
  if (rows.length) await notifyForActivity({ id: rows[0].id, workspaceId: entry.workspaceId, kind: p.kind, title: p.title, actorMemberId: entry.memberId, actorName: await agentName(entry.memberId), actorIsAgent: true, teamId, visibility: teamId ? (p.visibility ?? "team") : "workspace", assigneeMemberId: null });
  if (rows.length && (teamId ? (p.visibility ?? "team") : "workspace") === "workspace") await emitEvent(entry.workspaceId, "activity.created", { id: rows[0].id, kind: p.kind, title: p.title, url: null, source: "agent", actor: await agentName(entry.memberId), occurred_at: new Date().toISOString() });
  return { duplicate: rows.length === 0 };
}

export async function touchToken(tokenId: string): Promise<void> {
  await getDb().update(personalAccessTokens).set({ lastUsedAt: new Date() }).where(eq(personalAccessTokens.id, tokenId));
}

/** Processes buffered agent calls in one database session. Invalid calls are dropped and logged. */
export async function flushAgentCalls(): Promise<{ processed: number; failed: number }> {
  const calls = await listAgentCalls();
  let failed = 0;
  const used = new Set<string>();
  for (const { call } of calls) {
    try {
      if (call.type === "checkin") await writeAgentCheckin(call.entry, call.payload);
      else await writeAgentActivity(call.entry, call.payload);
      used.add(call.entry.tokenId);
    } catch (e) {
      failed++;
      console.error("agent call dropped", call.type, e instanceof Error ? e.message : e);
    }
  }
  for (const id of used) await touchToken(id);
  await removeAgentCalls(calls.map((c) => c.key));
  return { processed: calls.length - failed, failed };
}
