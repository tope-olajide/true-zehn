import "server-only";
import { jumpGoals } from "@/server/goals/service";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, max, notInArray, or, sql, type SQL } from "drizzle-orm";
import { zonedMidnight } from "@/lib/time";
import { getDb } from "@/server/db";
import { activities, projects, savedViews, teamMembers, teams, user, workspaceMembers } from "@/server/db/schema";
import { assertCan, can, canManageTeam } from "@/server/authz/policy";
import { slugify } from "@/server/auth/rules";
import { ServiceError } from "@/server/errors";
import type { Actor } from "@/server/workspaces/service";
import { dateBounds, type ActivityFilters } from "./filters";
import { listTeams } from "@/server/teams/service";
import { baseQuery, myTeams, visibleTo } from "./service";

export const PAGE_SIZE = 30;
const HUMAN_SOURCES = ["manual", "checkin"];

/** Filtered, permission-checked, keyset-paged activity (FR-027). Private records of others never match. */
export async function listActivity(actor: Actor, f: ActivityFilters, cursor: { at: Date; id: string } | null, tz: string) {
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  const conds: (SQL | undefined)[] = [visibleTo(actor, teamIds)];
  if (f.view === "mine") conds.push(eq(activities.actorMemberId, actor.memberId));
  if (f.view === "teams") conds.push(teamIds.length ? inArray(activities.teamId, teamIds) : sql`false`);
  if (f.team) conds.push(eq(activities.teamId, f.team));
  if (f.person) conds.push(eq(activities.actorMemberId, f.person));
  if (f.project) conds.push(eq(activities.projectId, f.project));
  if (f.kind) conds.push(eq(activities.kind, f.kind));
  if (f.source) conds.push(eq(activities.source, f.source));
  if (f.origin === "human") conds.push(inArray(activities.source, HUMAN_SOURCES));
  if (f.origin === "automated") conds.push(notInArray(activities.source, HUMAN_SOURCES));
  if (f.actor !== "any") conds.push(eq(user.memberType, f.actor));
  const b = dateBounds(f, (iso) => zonedMidnight(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10)), tz));
  if (b.gte) conds.push(gte(activities.occurredAt, b.gte));
  if (b.lt) conds.push(lt(activities.occurredAt, b.lt));
  if (cursor) conds.push(or(lt(activities.occurredAt, cursor.at), and(eq(activities.occurredAt, cursor.at), lt(activities.id, cursor.id))));
  const rows = await baseQuery()
    .where(and(...conds))
    .orderBy(desc(activities.occurredAt), desc(activities.id))
    .limit(PAGE_SIZE + 1);
  return { items: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}

/** Distinct sources present in the workspace, for the source filter. */
export async function activitySources(actor: Actor): Promise<string[]> {
  const rows = await getDb().selectDistinct({ source: activities.source }).from(activities).where(eq(activities.workspaceId, actor.workspaceId));
  return rows.map((r) => r.source).sort();
}

export async function listSavedViews(actor: Actor) {
  return getDb().select({ id: savedViews.id, name: savedViews.name, query: savedViews.query }).from(savedViews).where(eq(savedViews.memberId, actor.memberId)).orderBy(asc(savedViews.name));
}

export async function saveView(actor: Actor, name: string, query: string): Promise<void> {
  const db = getDb();
  const [n] = await db.select({ n: count() }).from(savedViews).where(eq(savedViews.memberId, actor.memberId));
  if (n.n >= 20) throw new ServiceError("You can keep up to 20 saved views.", "name");
  await db.insert(savedViews).values({ workspaceId: actor.workspaceId, memberId: actor.memberId, name, query });
}

export async function deleteView(actor: Actor, id: string): Promise<void> {
  await getDb().delete(savedViews).where(and(eq(savedViews.memberId, actor.memberId), eq(savedViews.id, id)));
}

export type ProjectRow = { id: string; name: string; slug: string; description: string | null; status: "active" | "archived"; teamId: string | null; teamName: string | null; items: number; lastAt: Date | null; canEdit: boolean };

/** Projects with counts of the activity the actor can see. */
export async function listProjectsWithStats(actor: Actor): Promise<ProjectRow[]> {
  const db = getDb();
  const mine = await myTeams(actor);
  const teamIds = mine.map((t) => t.id);
  const [rows, stats] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name, slug: projects.slug, description: projects.description, status: projects.status, teamId: projects.teamId, teamName: teams.name, createdBy: projects.createdBy })
      .from(projects)
      .leftJoin(teams, eq(teams.id, projects.teamId))
      .where(eq(projects.workspaceId, actor.workspaceId))
      .orderBy(asc(projects.status), asc(projects.name)),
    db
      .select({ projectId: activities.projectId, n: count(), lastAt: max(activities.occurredAt) })
      .from(activities)
      .where(and(visibleTo(actor, teamIds), isNotNull(activities.projectId)))
      .groupBy(activities.projectId),
  ]);
  const byId = new Map(stats.map((s) => [s.projectId, s]));
  const roleBy = await teamRoles(actor);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    status: r.status,
    teamId: r.teamId,
    teamName: r.teamName,
    items: byId.get(r.id)?.n ?? 0,
    lastAt: byId.get(r.id)?.lastAt ?? null,
    canEdit: canEditProject(actor, r, roleBy),
  }));
}

async function teamRoles(actor: Actor): Promise<Map<string, "lead" | "member">> {
  const rows = await getDb().select({ teamId: teamMembers.teamId, role: teamMembers.role }).from(teamMembers).where(eq(teamMembers.memberId, actor.memberId));
  return new Map(rows.map((r) => [r.teamId, r.role]));
}

function canEditProject(actor: Actor, p: { teamId: string | null; createdBy: string | null }, roles: Map<string, "lead" | "member">): boolean {
  if (p.createdBy === actor.userId && can(actor.role, "content.write")) return true;
  return canManageTeam(actor.role, p.teamId ? roles.get(p.teamId) ?? null : null);
}

export async function createProject(actor: Actor, input: { name: string; description: string | null; teamId: string | null }): Promise<{ slug: string }> {
  assertCan(actor.role, "content.write");
  const db = getDb();
  if (input.teamId && !(await myTeams(actor)).some((t) => t.id === input.teamId)) throw new ServiceError("Choose one of your teams.", "teamId");
  const base = slugify(input.name) || "project";
  const taken = new Set((await db.select({ slug: projects.slug }).from(projects).where(eq(projects.workspaceId, actor.workspaceId))).map((p) => p.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  await db.insert(projects).values({ workspaceId: actor.workspaceId, teamId: input.teamId, name: input.name, slug, description: input.description, createdBy: actor.userId });
  return { slug };
}

export async function updateProject(actor: Actor, id: string, input: { name: string; description: string | null; status: "active" | "archived" }): Promise<void> {
  const db = getDb();
  const [p] = await db.select({ teamId: projects.teamId, createdBy: projects.createdBy }).from(projects).where(and(eq(projects.workspaceId, actor.workspaceId), eq(projects.id, id))).limit(1);
  if (!p) throw new ServiceError("That project doesn't exist.");
  if (!canEditProject(actor, p, await teamRoles(actor))) throw new ServiceError("Only the project's creator, its team lead, or an admin can change it.");
  await db.update(projects).set({ ...input, updatedAt: new Date() }).where(and(eq(projects.workspaceId, actor.workspaceId), eq(projects.id, id)));
}

/** What a team has been doing (FR-101): focus from plans, what shipped, open blockers. Visibility applies. */
export async function teamOverview(actor: Actor, teamId: string) {
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  const since = new Date(Date.now() - 14 * 86_400_000);
  const rows = await baseQuery()
    .where(and(visibleTo(actor, teamIds), eq(activities.teamId, teamId), or(gte(activities.occurredAt, since), and(eq(activities.kind, "blocker"), isNull(activities.resolvedAt)))))
    .orderBy(desc(activities.occurredAt))
    .limit(200);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  return {
    focus: rows.filter((r) => r.kind === "plan" && r.occurredAt >= weekAgo).slice(0, 8),
    shipped: rows.filter((r) => r.kind === "shipped").slice(0, 8),
    decisions: rows.filter((r) => r.kind === "decision").slice(0, 5),
    blockers: rows.filter((r) => r.kind === "blocker" && !r.resolvedAt).slice(0, 8),
  };
}

/** Targets for the jump menu: visible teams, active people, active projects (loaded on open). */
export async function jumpTargets(actor: Actor) {
  const db = getDb();
  const [teamRows, people, projectRows, goalRows] = await Promise.all([
    listTeams(actor),
    db
      .select({ name: user.name, username: user.username })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active")))
      .orderBy(asc(user.name))
      .limit(200),
    db.select({ name: projects.name, slug: projects.slug }).from(projects).where(and(eq(projects.workspaceId, actor.workspaceId), eq(projects.status, "active"))).orderBy(asc(projects.name)).limit(100),
    jumpGoals(actor),
  ]);
  return { teams: teamRows.map((t) => ({ name: t.name, slug: t.slug })), people: people.filter((p) => p.username), projects: projectRows, goals: goalRows };
}
