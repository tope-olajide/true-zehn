import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { listProjects, visibleTo } from "@/server/activity/service";
import { listTeams } from "@/server/teams/service";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { activities, checkins, customMetrics, experimentMarkers, goalMilestones, goalPeople, goalStakeholderTeams, goalUpdates, learningItems, memoryRecords, projects, savedInsightViews, teamMembers, teams, user, workspaceMembers } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { visibleGoals } from "@/server/goals/service";
import type { Actor } from "@/server/workspaces/service";
import { buckets, customMetricDefinition, percent, previousRange, summarize, type InsightCard, type InsightFilters } from "./rules";

/**
 * Insights (FR-063, FR-064, FR-104). Every count is a query over records the reader can see,
 * narrowed by the filters; "My insights" counts only the reader's own records (private included,
 * shown only to them). Nothing is grouped by person, so no ranking can be built from this module.
 */

type Range = { from: string; to: string };
const start = (d: string) => new Date(`${d}T00:00:00Z`);
const end = (d: string) => new Date(`${d}T23:59:59.999Z`);
const between = (col: Parameters<typeof gte>[0], r: Range) => and(gte(col, start(r.from)), lte(col, end(r.to)));

async function myTeamIds(actor: Actor) {
  return (await getDb().select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)))).map((r) => r.id);
}

/** Reader's view for records with owner/team/visibility columns (Library, Memory). */
function ownedVisible(actor: Actor, teamIds: string[], mine: boolean, c: { owner: typeof learningItems.ownerMemberId | typeof memoryRecords.ownerMemberId; vis: typeof learningItems.visibility | typeof memoryRecords.visibility; team: typeof learningItems.teamId | typeof memoryRecords.teamId }): SQL {
  if (mine) return eq(c.owner, actor.memberId);
  return or(eq(c.owner, actor.memberId), eq(c.vis, "workspace"), teamIds.length ? and(eq(c.vis, "team"), inArray(c.team, teamIds)) : sql`false`)!;
}

async function measure(actor: Actor, f: InsightFilters, r: Range, teamIds: string[], goalIds: string[]) {
  const db = getDb();
  const act = and(
    visibleTo(actor, teamIds),
    f.mine ? eq(activities.actorMemberId, actor.memberId) : undefined,
    f.team ? eq(activities.teamId, f.team) : undefined,
    f.project ? eq(activities.projectId, f.project) : undefined,
  );
  const topic = (col: typeof learningItems.topics | typeof memoryRecords.topics) => (f.topic ? sql`${col} @> ${JSON.stringify([f.topic])}::jsonb` : undefined);
  const lib = and(eq(learningItems.workspaceId, actor.workspaceId), ownedVisible(actor, teamIds, f.mine, { owner: learningItems.ownerMemberId, vis: learningItems.visibility, team: learningItems.teamId }), f.team ? eq(learningItems.teamId, f.team) : undefined, f.project ? eq(learningItems.projectId, f.project) : undefined, topic(learningItems.topics));
  const mem = and(eq(memoryRecords.workspaceId, actor.workspaceId), ownedVisible(actor, teamIds, f.mine, { owner: memoryRecords.ownerMemberId, vis: memoryRecords.visibility, team: memoryRecords.teamId }), f.team ? eq(memoryRecords.teamId, f.team) : undefined, f.project ? eq(memoryRecords.projectId, f.project) : undefined, topic(memoryRecords.topics), ne(memoryRecords.status, "archived"));
  const ci = and(
    eq(checkins.workspaceId, actor.workspaceId),
    eq(checkins.status, "submitted"),
    f.mine ? eq(checkins.memberId, actor.memberId) : or(eq(checkins.memberId, actor.memberId), eq(checkins.visibility, "workspace"), teamIds.length ? inArray(checkins.teamId, teamIds) : sql`false`),
    f.team ? eq(checkins.teamId, f.team) : undefined,
    gte(checkins.checkinDate, r.from),
    lte(checkins.checkinDate, r.to),
  );
  // Blocker waits on someone who isn't on the blocker's team (a cross-team dependency).
  const crossTeam = sql<boolean>`(${activities.kind} = 'blocker' and ${activities.assigneeMemberId} is not null and ${activities.teamId} is not null and not exists (select 1 from ${teamMembers} tm where tm.team_id = ${activities.teamId} and tm.member_id = ${activities.assigneeMemberId}))`;
  const [work, cleared, updates, milestones, learned, saved, decisionsMem, cis] = await Promise.all([
    db
      .select({ kind: activities.kind, at: activities.occurredAt, agent: sql<boolean>`${user.memberType} = 'agent'`, crossTeam })
      .from(activities)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(act, between(activities.occurredAt, r)))
      .limit(10_000),
    db.select({ raised: activities.occurredAt, resolved: activities.resolvedAt }).from(activities).where(and(act, eq(activities.kind, "blocker"), isNotNull(activities.resolvedAt), between(activities.resolvedAt, r))).limit(5000),
    goalIds.length ? db.select({ goalId: goalUpdates.goalId, at: goalUpdates.publishedAt }).from(goalUpdates).where(and(inArray(goalUpdates.goalId, goalIds), between(goalUpdates.publishedAt, r), f.mine ? eq(goalUpdates.authorMemberId, actor.memberId) : undefined)).limit(5000) : Promise.resolve([]),
    goalIds.length ? db.select({ at: goalMilestones.doneAt }).from(goalMilestones).where(and(inArray(goalMilestones.goalId, goalIds), isNotNull(goalMilestones.doneAt), between(goalMilestones.doneAt, r))).limit(5000) : Promise.resolve([]),
    db.select({ at: learningItems.completedAt, topics: learningItems.topics }).from(learningItems).where(and(lib, isNotNull(learningItems.completedAt), between(learningItems.completedAt, r))).limit(5000),
    db.select({ at: learningItems.savedAt, topics: learningItems.topics }).from(learningItems).where(and(lib, between(learningItems.savedAt, r))).limit(5000),
    db.select({ at: memoryRecords.createdAt }).from(memoryRecords).where(and(mem, eq(memoryRecords.type, "decision"), between(memoryRecords.createdAt, r))).limit(5000),
    db.select({ at: checkins.checkinDate }).from(checkins).where(ci).limit(20_000),
  ]);
  return { work, cleared, updates, milestones, learned, saved, decisionsMem, cis };
}


async function peopleInScope(actor: Actor, f: InsightFilters): Promise<number> {
  if (f.mine) return 1;
  const db = getDb();
  const base = and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human"));
  if (f.team) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(teamMembers).innerJoin(workspaceMembers, eq(workspaceMembers.id, teamMembers.memberId)).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(and(base, eq(teamMembers.teamId, f.team)));
    return r?.n ?? 0;
  }
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(base);
  return r?.n ?? 0;
}

export async function computeInsights(actor: Actor, f: InsightFilters) {
  const teamIds = await myTeamIds(actor);
  const goalsAll = await visibleGoals(actor);
  const scoped = goalsAll.filter((g) => (!f.team || g.teamId === f.team) && (!f.mine || g.mine));
  const goalIds = scoped.map((g) => g.id).slice(0, 1000);
  const db = getDb();
  const [shared, people] = await Promise.all([
    goalIds.length
      ? Promise.all([
          db.selectDistinct({ id: goalStakeholderTeams.goalId }).from(goalStakeholderTeams).where(inArray(goalStakeholderTeams.goalId, goalIds)),
          db.selectDistinct({ id: goalPeople.goalId }).from(goalPeople).where(and(inArray(goalPeople.goalId, goalIds), eq(goalPeople.role, "contributor"))),
        ]).then(([a, b]) => new Set([...a, ...b].map((x) => x.id)))
      : Promise.resolve(new Set<string>()),
    peopleInScope(actor, f),
  ]);
  const prevRange = previousRange(f.period);
  const bs = buckets(f.period);
  const [now, prev] = await Promise.all([measure(actor, f, f.period, teamIds, goalIds), measure(actor, f, prevRange, teamIds, goalIds)]);
  const a = summarize(now, shared, people, f.period, bs);
  const b = summarize(prev, shared, people, prevRange, buckets(prevRange));
  const active = scoped.filter((g) => !g.archivedAt && g.status !== "done");
  const staleCutoff = Date.parse(`${f.period.to}T00:00:00Z`) - 14 * 86_400_000;
  const stale = active.filter((g) => !g.lastUpdateAt || new Date(g.lastUpdateAt).getTime() < staleCutoff).length;
  const statusCount = (s: string) => active.filter((g) => g.status === s).length;

  const cards: InsightCard[] = [
    { key: "delivery", value: a.delivery.value, previous: b.delivery.value, series: a.delivery.series, lines: [{ label: "Work shipped", value: String(a.delivery.shipped) }, { label: "Milestones done", value: String(a.delivery.milestones) }] },
    {
      key: "goals",
      value: a.goals.value,
      previous: b.goals.value,
      series: a.goals.series,
      lines: [
        { label: "On track", value: String(statusCount("on_track")) },
        { label: "At risk", value: String(statusCount("at_risk")) },
        { label: "Off track", value: String(statusCount("off_track")) },
        { label: "Stale (14+ days)", value: String(stale) },
      ],
    },
    { key: "blockers", value: a.blockers.value, previous: b.blockers.value, series: a.blockers.series, lines: [{ label: "Cleared", value: String(a.blockers.cleared) }, { label: "Median time to clear", value: a.blockers.medianDays === null ? "not enough data" : `${a.blockers.medianDays} days` }] },
    { key: "rhythm", value: a.rhythm.value, previous: b.rhythm.value, series: a.rhythm.series, lines: [{ label: "Participation", value: a.rhythm.participation === null ? "no one in scope" : `${a.rhythm.participation}%` }, { label: "People in scope", value: String(people) }] },
    { key: "learning", value: a.learning.value, previous: b.learning.value, series: a.learning.series, lines: [{ label: "Saved", value: String(a.learning.saved) }, { label: "Topics", value: a.learning.topics.join(", ") || "none yet" }] },
    { key: "decisions", value: a.decisions.value, previous: b.decisions.value, series: a.decisions.series, lines: [] },
    { key: "collaboration", value: a.collaboration.value, previous: b.collaboration.value, series: a.collaboration.series, lines: [{ label: "Blockers waiting on another team", value: String(a.collaboration.crossBlockers) }, { label: "Updates on shared goals", value: String(a.collaboration.sharedUpdates) }] },
    { key: "balance", value: a.balance.value, previous: b.balance.value, series: a.balance.series, lines: [], share: a.balance.kinds.map(([k, n]) => ({ label: k, value: n, percent: percent(n, a.balance.value) ?? 0 })) },
    { key: "agents", value: a.agents.value, previous: b.agents.value, series: a.agents.series, lines: [{ label: "Share of all work", value: a.agents.share === null ? "no work logged" : `${a.agents.share}%` }] },
  ];
  return { cards, buckets: bs, markers: await visibleMarkers(actor, teamIds, f), custom: await customMetricCards(actor, teamIds, f) };
}

// Experiment markers ---------------------------------------------------------------------------------

async function visibleMarkers(actor: Actor, teamIds: string[], f: InsightFilters) {
  return getDb()
    .select({ id: experimentMarkers.id, title: experimentMarkers.title, note: experimentMarkers.note, onDate: experimentMarkers.onDate, teamId: experimentMarkers.teamId, teamName: teams.name, createdByMemberId: experimentMarkers.createdByMemberId })
    .from(experimentMarkers)
    .leftJoin(teams, eq(teams.id, experimentMarkers.teamId))
    .where(
      and(
        eq(experimentMarkers.workspaceId, actor.workspaceId),
        gte(experimentMarkers.onDate, f.period.from),
        lte(experimentMarkers.onDate, f.period.to),
        or(isNull(experimentMarkers.teamId), teamIds.length ? inArray(experimentMarkers.teamId, teamIds) : sql`false`, eq(experimentMarkers.createdByMemberId, actor.memberId)),
        f.team ? or(isNull(experimentMarkers.teamId), eq(experimentMarkers.teamId, f.team)) : undefined,
      ),
    )
    .orderBy(asc(experimentMarkers.onDate))
    .limit(50);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function addMarker(actor: Actor, input: { title: string; onDate: string; note: string; teamId: string | null }): Promise<void> {
  assertCan(actor.role, "content.write");
  const title = input.title.trim().slice(0, 120);
  if (title.length < 3) throw new ServiceError("Give the marker a short name, like \"Async standups\".", "title");
  if (!DATE.test(input.onDate)) throw new ServiceError("Choose the date it started.", "onDate");
  if (input.teamId && !(await myTeamIds(actor)).includes(input.teamId)) throw new ServiceError("You can only add a team marker for a team you're on.", "teamId");
  await getDb().insert(experimentMarkers).values({ workspaceId: actor.workspaceId, teamId: input.teamId, title, onDate: input.onDate, note: input.note.trim().slice(0, 500) || null, createdByMemberId: actor.memberId });
}

export async function deleteMarker(actor: Actor, id: string): Promise<void> {
  const [m] = await getDb().select().from(experimentMarkers).where(and(eq(experimentMarkers.id, id), eq(experimentMarkers.workspaceId, actor.workspaceId))).limit(1);
  if (!m) throw new ServiceError("That marker doesn't exist.");
  if (m.createdByMemberId !== actor.memberId && actor.role !== "owner" && actor.role !== "admin") throw new ForbiddenError("Only the person who added it, or an admin, can remove it.");
  await getDb().delete(experimentMarkers).where(eq(experimentMarkers.id, m.id));
}

export async function listMarkers(actor: Actor) {
  const teamIds = await myTeamIds(actor);
  return getDb()
    .select({ id: experimentMarkers.id, title: experimentMarkers.title, note: experimentMarkers.note, onDate: experimentMarkers.onDate, teamName: teams.name, createdByMemberId: experimentMarkers.createdByMemberId })
    .from(experimentMarkers)
    .leftJoin(teams, eq(teams.id, experimentMarkers.teamId))
    .where(and(eq(experimentMarkers.workspaceId, actor.workspaceId), or(isNull(experimentMarkers.teamId), teamIds.length ? inArray(experimentMarkers.teamId, teamIds) : sql`false`, eq(experimentMarkers.createdByMemberId, actor.memberId))))
    .orderBy(desc(experimentMarkers.onDate))
    .limit(100);
}

// Saved views ------------------------------------------------------------------------------------------

export async function listInsightViews(actor: Actor) {
  return getDb().select({ id: savedInsightViews.id, name: savedInsightViews.name, query: savedInsightViews.query }).from(savedInsightViews).where(and(eq(savedInsightViews.workspaceId, actor.workspaceId), eq(savedInsightViews.memberId, actor.memberId))).orderBy(asc(savedInsightViews.name)).limit(50);
}

export async function saveInsightView(actor: Actor, name: string, query: string): Promise<void> {
  const n = name.trim().slice(0, 60);
  if (n.length < 2) throw new ServiceError("Name the view.", "name");
  // Only known filter keys are kept, so a saved view can't carry anything else.
  const q = new URLSearchParams(query);
  const clean = new URLSearchParams();
  for (const k of ["period", "from", "to", "team", "project", "topic", "mine"]) if (q.get(k)) clean.set(k, q.get(k)!.slice(0, 60));
  const existing = await listInsightViews(actor);
  if (existing.length >= 20) throw new ServiceError("You can keep up to 20 views. Delete one first.");
  await getDb().insert(savedInsightViews).values({ workspaceId: actor.workspaceId, memberId: actor.memberId, name: n, query: clean.toString() });
}

export async function deleteInsightView(actor: Actor, id: string): Promise<void> {
  await getDb().delete(savedInsightViews).where(and(eq(savedInsightViews.id, id), eq(savedInsightViews.memberId, actor.memberId)));
}

// Custom metrics ---------------------------------------------------------------------------------------

const KINDS = ["shipped", "progress", "decision", "blocker", "plan", "action"];
const SOURCES = ["manual", "github", "agent", "checkin"];

export async function listCustomMetrics(actor: Actor) {
  return getDb()
    .select({ m: customMetrics, projectName: projects.name })
    .from(customMetrics)
    .leftJoin(projects, eq(projects.id, customMetrics.projectId))
    .where(and(eq(customMetrics.workspaceId, actor.workspaceId), or(eq(customMetrics.visibility, "workspace"), eq(customMetrics.createdByMemberId, actor.memberId))))
    .orderBy(asc(customMetrics.name))
    .limit(24);
}

export async function addCustomMetric(actor: Actor, input: { name: string; kind: string; source: string; projectId: string | null; actorType: string; visibility: string }): Promise<void> {
  assertCan(actor.role, "content.write");
  const name = input.name.trim().slice(0, 60);
  if (name.length < 2) throw new ServiceError("Name the metric, like \"Releases from GitHub\".", "name");
  const kind = KINDS.includes(input.kind) ? input.kind : null;
  const source = SOURCES.includes(input.source) ? input.source : null;
  const actorType = input.actorType === "agent" || input.actorType === "human" ? input.actorType : "any";
  if (!kind && !source && !input.projectId && actorType === "any") throw new ServiceError("Pick at least one filter, or it just counts all work.", "kind");
  if (input.projectId) {
    const [p] = await getDb().select({ id: projects.id }).from(projects).where(and(eq(projects.id, input.projectId), eq(projects.workspaceId, actor.workspaceId))).limit(1);
    if (!p) throw new ServiceError("Choose a project in this workspace.", "projectId");
  }
  const visibility = input.visibility === "workspace" && (actor.role === "owner" || actor.role === "admin") ? "workspace" : "private";
  await getDb().insert(customMetrics).values({ workspaceId: actor.workspaceId, createdByMemberId: actor.memberId, name, kind, source, projectId: input.projectId, actorType, visibility });
}

export async function deleteCustomMetric(actor: Actor, id: string): Promise<void> {
  const [m] = await getDb().select().from(customMetrics).where(and(eq(customMetrics.id, id), eq(customMetrics.workspaceId, actor.workspaceId))).limit(1);
  if (!m) throw new ServiceError("That metric doesn't exist.");
  if (m.createdByMemberId !== actor.memberId && actor.role !== "owner" && actor.role !== "admin") throw new ForbiddenError();
  await getDb().delete(customMetrics).where(eq(customMetrics.id, m.id));
}

async function customMetricCards(actor: Actor, teamIds: string[], f: InsightFilters) {
  const list = await listCustomMetrics(actor);
  if (!list.length) return [];
  const db = getDb();
  const prev = previousRange(f.period);
  const count = async (m: (typeof list)[number]["m"], r: Range) => {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(activities)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(
        and(
          visibleTo(actor, teamIds),
          f.mine ? eq(activities.actorMemberId, actor.memberId) : undefined,
          f.team ? eq(activities.teamId, f.team) : undefined,
          m.kind ? sql`${activities.kind} = ${m.kind}` : undefined,
          m.source ? eq(activities.source, m.source) : undefined,
          m.projectId ? eq(activities.projectId, m.projectId) : f.project ? eq(activities.projectId, f.project) : undefined,
          m.actorType === "agent" ? eq(user.memberType, "agent") : m.actorType === "human" ? eq(user.memberType, "human") : undefined,
          between(activities.occurredAt, r),
        ),
      );
    return row?.n ?? 0;
  };
  return Promise.all(
    list.map(async ({ m, projectName }) => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      source: m.source,
      projectId: m.projectId,
      actorType: m.actorType,
      visibility: m.visibility,
      canDelete: m.createdByMemberId === actor.memberId || actor.role === "owner" || actor.role === "admin",
      definition: customMetricDefinition(m, projectName),
      value: await count(m, f.period),
      previous: await count(m, prev),
    })),
  );
}

export async function insightFilterOptions(actor: Actor) {
  const [allTeams, allProjects, mine] = await Promise.all([listTeams(actor), listProjects(actor), myTeamIds(actor)]);
  return { teams: allTeams.map((t) => ({ id: t.id, name: t.name })), projects: allProjects.map((p) => ({ id: p.id, name: p.name })), myTeamIds: mine };
}
