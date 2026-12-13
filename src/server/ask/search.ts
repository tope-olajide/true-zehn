import "server-only";
import { and, eq, gte, inArray, isNotNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { visibleTo } from "@/server/activity/service";
import { getDb } from "@/server/db";
import { activities, checkins, goals, goalUpdates, learningItems, memoryEvidence, memoryRecords, recordLinks, teamMembers, user, workspaceMembers, type AskPlan, type SourceType } from "@/server/db/schema";
import { visibleGoals } from "@/server/goals/service";
import type { Actor } from "@/server/workspaces/service";
import { tsQueryText, type Source } from "./rules";

/**
 * Permission-filtered full-text retrieval across the workspace (FR-049, FR-052). Every query
 * filters by the asker's visibility in SQL; private check-in fields are never indexed or read.
 */
type Ctx = { actor: Actor; teamIds: string[]; goalIds: string[]; plan: AskPlan; tsq: SQL | null; ids: string[] | null; limit: number; recent?: boolean };

const end = (d: string) => new Date(`${d}T23:59:59.999Z`);
const start = (d: string) => new Date(`${d}T00:00:00Z`);
const rank = (col: string, tsq: SQL | null) => (tsq ? sql<number>`ts_rank(${sql.raw(col)}, ${tsq})` : sql<number>`0`);
/** By ids, by full-text match, or (recent mode) no text filter at all; never "everything" by accident. */
const match = (col: string, tsq: SQL | null, idCol: SQL | ReturnType<typeof eq> | undefined, ids: string[] | null, recent = false) => (ids ? idCol : tsq ? sql`${sql.raw(col)} @@ ${tsq}` : recent ? undefined : sql`false`);
const clip = (s: string | null | undefined, n = 700) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

async function fromActivities(c: Ctx): Promise<Source[]> {
  const p = c.plan;
  const rows = await getDb()
    .select({ id: activities.id, title: activities.title, body: activities.body, kind: activities.kind, at: activities.occurredAt, who: user.name, score: rank('"activities"."search"', c.tsq) })
    .from(activities)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(
      and(
        visibleTo(c.actor, c.teamIds),
        match('"activities"."search"', c.tsq, c.ids ? inArray(activities.id, c.ids) : undefined, c.ids, c.recent),
        p.from ? gte(activities.occurredAt, start(p.from)) : undefined,
        p.to ? lte(activities.occurredAt, end(p.to)) : undefined,
        p.teamId ? eq(activities.teamId, p.teamId) : undefined,
        p.projectId ? eq(activities.projectId, p.projectId) : undefined,
        p.source ? eq(activities.source, p.source) : undefined,
        p.actorType ? eq(user.memberType, p.actorType) : undefined,
      ),
    )
    .orderBy(sql`7 desc`, sql`${activities.occurredAt} desc`)
    .limit(c.limit);
  return rows.map((r) => ({ type: "activity" as const, id: r.id, title: r.title, text: `${r.kind}: ${clip(r.body) || r.title}`, date: r.at.toISOString().slice(0, 10), who: r.who, href: `/activity/${r.id}`, score: Number(r.score) }));
}

async function fromCheckins(c: Ctx): Promise<Source[]> {
  const p = c.plan;
  if (p.projectId || p.source) return [];
  const rows = await getDb()
    .select({ id: checkins.id, date: checkins.checkinDate, progress: checkins.progress, plan: checkins.plan, learning: checkins.learning, who: user.name, score: rank('"checkins"."search"', c.tsq) })
    .from(checkins)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, checkins.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(
      and(
        eq(checkins.workspaceId, c.actor.workspaceId),
        eq(checkins.status, "submitted"),
        or(eq(checkins.memberId, c.actor.memberId), eq(checkins.visibility, "workspace"), c.teamIds.length ? inArray(checkins.teamId, c.teamIds) : sql`false`),
        match('"checkins"."search"', c.tsq, c.ids ? inArray(checkins.id, c.ids) : undefined, c.ids, c.recent),
        p.from ? gte(checkins.checkinDate, p.from) : undefined,
        p.to ? lte(checkins.checkinDate, p.to) : undefined,
        p.teamId ? eq(checkins.teamId, p.teamId) : undefined,
        p.actorType ? eq(user.memberType, p.actorType) : undefined,
      ),
    )
    .orderBy(sql`7 desc`, sql`${checkins.checkinDate} desc`)
    .limit(c.limit);
  return rows.map((r) => ({
    type: "checkin" as const,
    id: r.id,
    title: `${r.who}'s check-in, ${r.date}`,
    text: clip([r.progress && `Progress: ${r.progress}`, r.plan && `Plan: ${r.plan}`, r.learning && `Learned: ${r.learning}`].filter(Boolean).join(" · ")),
    date: r.date,
    who: r.who,
    href: `/check-ins/team?date=${r.date}`,
    score: Number(r.score),
  }));
}

async function fromGoals(c: Ctx): Promise<Source[]> {
  if (!c.goalIds.length || c.plan.projectId || c.plan.source) return [];
  const p = c.plan;
  const ids = c.ids ? c.goalIds.filter((g) => c.ids!.includes(g)) : c.goalIds;
  if (!ids.length) return [];
  const rows = await getDb()
    .select({ id: goals.id, title: goals.title, description: goals.description, status: goals.status, progress: goals.progress, updatedAt: goals.updatedAt, score: rank('"goals"."search"', c.tsq) })
    .from(goals)
    .where(and(inArray(goals.id, ids), c.ids ? undefined : match('"goals"."search"', c.tsq, undefined, null, c.recent), p.teamId ? eq(goals.teamId, p.teamId) : undefined))
    .orderBy(sql`7 desc`)
    .limit(c.limit);
  return rows.map((r) => ({ type: "goal" as const, id: r.id, title: r.title, text: `${r.status.replace("_", " ")}, ${Math.round(r.progress)}%. ${clip(r.description, 500)}`, date: r.updatedAt.toISOString().slice(0, 10), who: null, href: `/goals/${r.id}`, score: Number(r.score) }));
}

async function fromGoalUpdates(c: Ctx): Promise<Source[]> {
  if (!c.goalIds.length || c.plan.projectId || c.plan.source) return [];
  const p = c.plan;
  const rows = await getDb()
    .select({ id: goalUpdates.id, goalId: goalUpdates.goalId, goalTitle: goals.title, body: goalUpdates.body, status: goalUpdates.status, progress: goalUpdates.progress, at: goalUpdates.publishedAt, who: user.name, score: rank('"goal_updates"."search"', c.tsq) })
    .from(goalUpdates)
    .innerJoin(goals, eq(goals.id, goalUpdates.goalId))
    .leftJoin(workspaceMembers, eq(workspaceMembers.id, goalUpdates.authorMemberId))
    .leftJoin(user, eq(user.id, workspaceMembers.userId))
    .where(
      and(
        inArray(goalUpdates.goalId, c.goalIds),
        match('"goal_updates"."search"', c.tsq, c.ids ? inArray(goalUpdates.id, c.ids) : undefined, c.ids, c.recent),
        p.from ? gte(goalUpdates.publishedAt, start(p.from)) : undefined,
        p.to ? lte(goalUpdates.publishedAt, end(p.to)) : undefined,
        p.teamId ? eq(goals.teamId, p.teamId) : undefined,
      ),
    )
    .orderBy(sql`9 desc`, sql`${goalUpdates.publishedAt} desc`)
    .limit(c.limit);
  return rows.map((r) => ({ type: "goal_update" as const, id: r.id, title: `Update on “${r.goalTitle}”`, text: `${r.status.replace("_", " ")}, ${Math.round(r.progress)}%. ${clip(r.body)}`, date: r.at.toISOString().slice(0, 10), who: r.who, href: `/goals/${r.goalId}`, score: Number(r.score) }));
}

async function fromLearning(c: Ctx): Promise<Source[]> {
  const p = c.plan;
  if (p.source || p.actorType === "agent") return [];
  const rows = await getDb()
    .select({ id: learningItems.id, title: learningItems.title, summary: learningItems.summary, excerpt: learningItems.excerpt, notes: learningItems.notes, type: learningItems.type, at: learningItems.savedAt, who: user.name, score: rank('"learning_items"."search"', c.tsq) })
    .from(learningItems)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, learningItems.ownerMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(
      and(
        eq(learningItems.workspaceId, c.actor.workspaceId),
        or(eq(learningItems.ownerMemberId, c.actor.memberId), eq(learningItems.visibility, "workspace"), c.teamIds.length ? and(eq(learningItems.visibility, "team"), inArray(learningItems.teamId, c.teamIds)) : sql`false`),
        match('"learning_items"."search"', c.tsq, c.ids ? inArray(learningItems.id, c.ids) : undefined, c.ids, c.recent),
        p.from ? gte(learningItems.savedAt, start(p.from)) : undefined,
        p.to ? lte(learningItems.savedAt, end(p.to)) : undefined,
        p.teamId ? eq(learningItems.teamId, p.teamId) : undefined,
        p.projectId ? eq(learningItems.projectId, p.projectId) : undefined,
      ),
    )
    .orderBy(sql`9 desc`, sql`${learningItems.savedAt} desc`)
    .limit(c.limit);
  return rows.map((r) => ({ type: "learning" as const, id: r.id, title: r.title, text: `${r.type}. ${clip(r.summary ?? r.excerpt ?? r.notes)}`, date: r.at.toISOString().slice(0, 10), who: r.who, href: `/library/${r.id}`, score: Number(r.score) }));
}

async function fromMemory(c: Ctx): Promise<Source[]> {
  const p = c.plan;
  if (p.source || p.actorType === "agent") return [];
  const rows = await getDb()
    .select({ id: memoryRecords.id, title: memoryRecords.title, body: memoryRecords.body, type: memoryRecords.type, status: memoryRecords.status, decidedOn: memoryRecords.decidedOn, at: memoryRecords.createdAt, who: user.name, score: rank('"memory_records"."search"', c.tsq) })
    .from(memoryRecords)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, memoryRecords.ownerMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(
      and(
        eq(memoryRecords.workspaceId, c.actor.workspaceId),
        ne(memoryRecords.status, "archived"),
        or(eq(memoryRecords.ownerMemberId, c.actor.memberId), eq(memoryRecords.visibility, "workspace"), c.teamIds.length ? and(eq(memoryRecords.visibility, "team"), inArray(memoryRecords.teamId, c.teamIds)) : sql`false`),
        match('"memory_records"."search"', c.tsq, c.ids ? inArray(memoryRecords.id, c.ids) : undefined, c.ids, c.recent),
        p.teamId ? eq(memoryRecords.teamId, p.teamId) : undefined,
        p.projectId ? eq(memoryRecords.projectId, p.projectId) : undefined,
      ),
    )
    .orderBy(sql`9 desc`, sql`${memoryRecords.createdAt} desc`)
    .limit(c.limit);
  return rows.map((r) => ({ type: "memory" as const, id: r.id, title: r.title, text: `${r.type}${r.status === "superseded" ? " (replaced by a newer record)" : ""}. ${clip(r.body)}`, date: r.decidedOn ?? r.at.toISOString().slice(0, 10), who: r.who, href: `/memory/${r.id}`, score: Number(r.score) }));
}

const FETCH: Record<SourceType, (c: Ctx) => Promise<Source[]>> = { activity: fromActivities, checkin: fromCheckins, goal: fromGoals, goal_update: fromGoalUpdates, learning: fromLearning, memory: fromMemory };
export const ALL_TYPES = Object.keys(FETCH) as SourceType[];

async function context(actor: Actor) {
  const [teams, goalRows] = await Promise.all([getDb().select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId))), visibleGoals(actor, { archived: "any" })]);
  return { teamIds: teams.map((t) => t.id), goalIds: goalRows.map((g) => g.id) };
}

/** Full-text search over every module the asker can see, best matches first. */
export async function searchAll(actor: Actor, plan: AskPlan, perType = 8): Promise<{ sources: Source[]; types: SourceType[] }> {
  const types = plan.types.length ? plan.types : ALL_TYPES;
  const q = tsQueryText(plan.terms);
  if (!q) return { sources: [], types };
  const tsq = sql`websearch_to_tsquery('english', ${q})`;
  const ctx = await context(actor);
  const lists = await Promise.all(types.map((t) => FETCH[t]({ actor, ...ctx, plan, tsq, ids: null, limit: perType })));
  return { sources: lists.flat().sort((a, b) => b.score - a.score), types };
}

/**
 * Link expansion: records linked to the hits (goal ↔ work and Library, memory evidence), each
 * fetched through the same permission filters. Date and team filters don't apply to links.
 */
export async function expandLinks(actor: Actor, hits: Source[], max = 8): Promise<Source[]> {
  const ids = hits.map((h) => h.id);
  if (!ids.length) return [];
  const db = getDb();
  const [links, evidence] = await Promise.all([
    db.select({ fromType: recordLinks.fromType, fromId: recordLinks.fromId, toType: recordLinks.toType, toId: recordLinks.toId }).from(recordLinks).where(and(eq(recordLinks.workspaceId, actor.workspaceId), isNotNull(recordLinks.confirmedAt), or(inArray(recordLinks.fromId, ids), inArray(recordLinks.toId, ids)))).limit(100),
    db.select({ memoryId: memoryEvidence.memoryId, type: memoryEvidence.type, refId: memoryEvidence.refId }).from(memoryEvidence).where(or(inArray(memoryEvidence.memoryId, ids), inArray(memoryEvidence.refId, ids))).limit(100),
  ]);
  const want: Record<SourceType, Set<string>> = { activity: new Set(), checkin: new Set(), goal: new Set(), goal_update: new Set(), learning: new Set(), memory: new Set() };
  const add = (type: string, id: string) => {
    if (!ids.includes(id) && type in want) want[type as SourceType].add(id);
  };
  for (const l of links) {
    add(l.fromType, l.fromId);
    add(l.toType, l.toId);
  }
  for (const e of evidence) {
    add("memory", e.memoryId);
    add(e.type, e.refId);
  }
  const ctx = await context(actor);
  const open: AskPlan = { terms: [], from: null, to: null, types: [], teamId: null, projectId: null, source: null, actorType: null, planner: "rules" };
  const lists = await Promise.all((Object.keys(want) as SourceType[]).filter((t) => want[t].size).map((t) => FETCH[t]({ actor, ...ctx, plan: open, tsq: null, ids: [...want[t]], limit: max })));
  return lists.flat().slice(0, max);
}

/** Fetches specific records through the same permission filters (citation re-checks). */
export async function fetchByIds(actor: Actor, type: SourceType, ids: string[]): Promise<Source[]> {
  if (!ids.length) return [];
  const ctx = await context(actor);
  const open: AskPlan = { terms: [], from: null, to: null, types: [], teamId: null, projectId: null, source: null, actorType: null, planner: "rules" };
  return FETCH[type]({ actor, ...ctx, plan: open, tsq: null, ids, limit: ids.length });
}

/** The newest records in scope (last 7 days unless the plan says otherwise), for broad standing questions. */
export async function recentAll(actor: Actor, plan: AskPlan, perType = 5): Promise<Source[]> {
  const types = plan.types.length ? plan.types : ALL_TYPES;
  const p = { ...plan, from: plan.from ?? new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10) };
  const ctx = await context(actor);
  const lists = await Promise.all(types.map((t) => FETCH[t]({ actor, ...ctx, plan: p, tsq: null, ids: null, limit: perType, recent: true })));
  return lists.flat().sort((a, b) => b.date.localeCompare(a.date));
}
