import { emitEvent } from "@/server/api/webhooks";
import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { audit } from "@/server/audit";
import { can, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import {
  activities,
  goalMilestones,
  goalPeople,
  goals,
  goalStakeholderTeams,
  goalUpdates,
  recordLinks,
  teamMembers,
  teams,
  user,
  workspaceMembers,
  type GoalCadence,
  type GoalStatus,
  type GoalType,
  type GoalVisibility,
  type ProgressMode,
} from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { markdownToText } from "@/lib/markdown";
import { notify } from "@/server/notifications/emit";
import { actorToday } from "@/server/checkins/service";
import { visibleTo } from "@/server/activity/service";
import type { Actor } from "@/server/workspaces/service";
import {
  canManageGoal,
  canSeeGoal,
  canUpdateGoal,
  capVisibility,
  evidenceGap,
  MAX_DEPTH,
  nextUpdateDate,
  progressFor,
  riskSignal,
  STATUS_LABELS,
  typeForDepth,
  type GoalAccess,
  type GoalViewer,
  type RiskSignal,
} from "./rules";

type GoalRow = typeof goals.$inferSelect;
export const GOAL_LINK = { fromType: "goal", toType: "activity", linkType: "supports" } as const;

async function viewerFor(actor: Actor): Promise<GoalViewer> {
  const rows = await getDb()
    .select({ teamId: teamMembers.teamId, role: teamMembers.role })
    .from(teamMembers)
    .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)));
  return {
    memberId: actor.memberId,
    teamIds: new Set(rows.map((r) => r.teamId)),
    leadOf: new Set(rows.filter((r) => r.role === "lead").map((r) => r.teamId)),
    isAdmin: can(actor.role, "teams.manageAny"),
    canWrite: can(actor.role, "content.write"),
  };
}

async function accessFor(rows: GoalRow[]): Promise<Map<string, GoalAccess>> {
  const ids = rows.map((r) => r.id);
  const db = getDb();
  const [st, people] = ids.length
    ? await Promise.all([
        db.select().from(goalStakeholderTeams).where(inArray(goalStakeholderTeams.goalId, ids)),
        db.select({ goalId: goalPeople.goalId, memberId: goalPeople.memberId }).from(goalPeople).where(and(inArray(goalPeople.goalId, ids), eq(goalPeople.role, "contributor"))),
      ])
    : [[], []];
  return new Map(
    rows.map((r) => [
      r.id,
      {
        ownerMemberId: r.ownerMemberId,
        createdByMemberId: r.createdByMemberId,
        teamId: r.teamId,
        visibility: r.visibility,
        stakeholderTeamIds: st.filter((s) => s.goalId === r.id).map((s) => s.teamId),
        contributorIds: people.filter((p) => p.goalId === r.id).map((p) => p.memberId),
      },
    ]),
  );
}

const owner = alias(workspaceMembers, "goal_owner");
const ownerUser = alias(user, "goal_owner_user");

export type GoalListRow = GoalRow & { ownerName: string; teamName: string | null; risk: RiskSignal; following: boolean; mine: boolean };

/** Every goal the actor can see (archived only on request), with owner and team names and risk. */
export async function visibleGoals(actor: Actor, { archived = false }: { archived?: boolean | "any" } = {}): Promise<GoalListRow[]> {
  const db = getDb();
  const [v, { today }] = await Promise.all([viewerFor(actor), actorToday(actor)]);
  const rows = await db
    .select({ g: goals, ownerName: ownerUser.name, teamName: teams.name })
    .from(goals)
    .innerJoin(owner, eq(owner.id, goals.ownerMemberId))
    .innerJoin(ownerUser, eq(ownerUser.id, owner.userId))
    .leftJoin(teams, eq(teams.id, goals.teamId))
    .where(and(eq(goals.workspaceId, actor.workspaceId), archived === "any" ? undefined : archived ? isNotNull(goals.archivedAt) : isNull(goals.archivedAt)))
    .orderBy(asc(goals.depth), asc(goals.title))
    .limit(1000);
  const access = await accessFor(rows.map((r) => r.g));
  const visible = rows.filter((r) => canSeeGoal(v, access.get(r.g.id)!));
  const mine = visible.length
    ? await db.select({ goalId: goalPeople.goalId, role: goalPeople.role }).from(goalPeople).where(and(eq(goalPeople.memberId, actor.memberId), inArray(goalPeople.goalId, visible.map((r) => r.g.id))))
    : [];
  const followed = new Set(mine.filter((m) => m.role === "follower").map((m) => m.goalId));
  const contributing = new Set(mine.filter((m) => m.role === "contributor").map((m) => m.goalId));
  return visible.map((r) => ({
    ...r.g,
    ownerName: r.ownerName,
    teamName: r.teamName,
    following: followed.has(r.g.id),
    mine: r.g.ownerMemberId === actor.memberId || contributing.has(r.g.id),
    risk: riskSignal({ ...r.g, archived: Boolean(r.g.archivedAt) }, today),
  }));
}

export type GoalScope = "mine" | "team" | "all";

export async function listGoals(actor: Actor, scope: GoalScope, archived = false): Promise<GoalListRow[]> {
  const all = await visibleGoals(actor, { archived });
  if (scope === "all") return all;
  if (scope === "mine") return all.filter((g) => g.mine || g.following);
  const v = await viewerFor(actor);
  return all.filter((g) => g.teamId && v.teamIds.has(g.teamId));
}

/** Morning Brief "Your goals" strip (FR-094): goals you own, contribute to or follow, riskiest first. */
export async function myGoalsStrip(actor: Actor): Promise<GoalListRow[]> {
  const rank = { off_track: 0, at_risk: 1, ok: 2 } as const;
  return (await listGoals(actor, "mine"))
    .filter((g) => g.status !== "done")
    .sort((a, b) => rank[a.risk.level] - rank[b.risk.level] || (a.nextUpdateDue ?? "9").localeCompare(b.nextUpdateDue ?? "9"))
    .slice(0, 5);
}

export async function loadGoal(actor: Actor, id: string): Promise<{ g: GoalRow; v: GoalViewer; a: GoalAccess }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ServiceError("That goal doesn't exist.");
  const [g] = await getDb().select().from(goals).where(and(eq(goals.id, id), eq(goals.workspaceId, actor.workspaceId))).limit(1);
  if (!g) throw new ServiceError("That goal doesn't exist or you can't see it.");
  const [v, access] = await Promise.all([viewerFor(actor), accessFor([g])]);
  const a = access.get(g.id)!;
  if (!canSeeGoal(v, a)) throw new ServiceError("That goal doesn't exist or you can't see it.");
  return { g, v, a };
}

export async function getGoal(actor: Actor, id: string) {
  const { g, v, a } = await loadGoal(actor, id);
  const db = getDb();
  const author = alias(workspaceMembers, "update_author");
  const authorUser = alias(user, "update_author_user");
  const teamIds = [...v.teamIds];
  const [all, updates, milestones, people, stakeholders, links, { today }] = await Promise.all([
    visibleGoals(actor, { archived: "any" }),
    db
      .select({ u: goalUpdates, authorName: authorUser.name, authorUsername: authorUser.username })
      .from(goalUpdates)
      .leftJoin(author, eq(author.id, goalUpdates.authorMemberId))
      .leftJoin(authorUser, eq(authorUser.id, author.userId))
      .where(eq(goalUpdates.goalId, g.id))
      .orderBy(desc(goalUpdates.publishedAt))
      .limit(100),
    db.select().from(goalMilestones).where(eq(goalMilestones.goalId, g.id)).orderBy(asc(goalMilestones.position), asc(goalMilestones.createdAt)),
    db
      .select({ memberId: goalPeople.memberId, role: goalPeople.role, name: user.name, username: user.username })
      .from(goalPeople)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, goalPeople.memberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(eq(goalPeople.goalId, g.id))
      .orderBy(asc(user.name)),
    db.select({ id: teams.id, name: teams.name }).from(goalStakeholderTeams).innerJoin(teams, eq(teams.id, goalStakeholderTeams.teamId)).where(eq(goalStakeholderTeams.goalId, g.id)),
    db
      .select({ id: activities.id, kind: activities.kind, title: activities.title, occurredAt: activities.occurredAt, source: activities.source, url: activities.url, linkedAt: recordLinks.createdAt })
      .from(recordLinks)
      .innerJoin(activities, eq(activities.id, recordLinks.toId))
      .where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.fromId, g.id), eq(recordLinks.toType, GOAL_LINK.toType), isNotNull(recordLinks.confirmedAt), visibleTo(actor, teamIds)))
      .orderBy(desc(activities.occurredAt))
      .limit(200),
    actorToday(actor),
  ]);
  const self = all.find((x) => x.id === g.id)!;
  const children = all.filter((x) => x.parentId === g.id);
  const ancestors: GoalListRow[] = [];
  for (let p = g.parentId; p; ) {
    const row = all.find((x) => x.id === p);
    if (!row) break;
    ancestors.unshift(row);
    p = row.parentId;
  }
  const isOwner = g.ownerMemberId === actor.memberId;
  return {
    goal: self,
    ancestors,
    children,
    updates: updates.map((u) => ({ ...u.u, authorName: u.authorName ?? "Former member", authorUsername: u.authorUsername })),
    milestones,
    people,
    stakeholders,
    links,
    today,
    canManage: canManageGoal(v, a),
    canUpdate: canUpdateGoal(v, a),
    canAddChild: canManageGoal(v, a) && g.depth < MAX_DEPTH && !g.archivedAt,
    isOwner,
    following: people.some((p) => p.memberId === actor.memberId && p.role === "follower"),
    // The gap note is the owner's to act on first (FR-097).
    gapNote: isOwner || canManageGoal(v, a) ? evidenceGap(updates.map((u) => u.u), links.map((l) => l.occurredAt)) : null,
  };
}

export type GoalInput = {
  title: string;
  description: string | null;
  type: GoalType;
  parentId: string | null;
  ownerMemberId: string;
  teamId: string | null;
  visibility: GoalVisibility;
  progressMode: ProgressMode;
  startValue: number | null;
  targetValue: number | null;
  unit: string | null;
  startDate: string | null;
  dueDate: string | null;
  cadence: GoalCadence;
};

async function checkMember(actor: Actor, memberId: string): Promise<{ name: string }> {
  const [m] = await getDb()
    .select({ name: user.name })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human")))
    .limit(1);
  if (!m) throw new ServiceError("Choose an active person in this workspace.", "ownerMemberId");
  return m;
}

function validate(input: GoalInput) {
  if (input.title.length < 3 || input.title.length > 160) throw new ServiceError("Use 3 to 160 characters.", "title");
  if (input.description && input.description.length > 5000) throw new ServiceError("Keep the description under 5,000 characters.", "description");
  if (input.visibility === "team" && !input.teamId) throw new ServiceError("Choose a team, or share with the whole workspace.", "visibility");
  if (input.progressMode === "metric") {
    if (input.startValue === null || input.targetValue === null) throw new ServiceError("A measured goal needs a start and a target.", "targetValue");
    if (input.startValue === input.targetValue) throw new ServiceError("The target must differ from the start.", "targetValue");
  }
  if (input.startDate && input.dueDate && input.dueDate < input.startDate) throw new ServiceError("The due date must be after the start date.", "dueDate");
}

/** Re-derives roll-up progress up the tree after a change (at most 3 levels). */
async function recomputeAncestors(goalId: string | null): Promise<void> {
  const db = getDb();
  for (let id = goalId, n = 0; id && n < 4; n++) {
    const [g] = await db.select().from(goals).where(eq(goals.id, id)).limit(1);
    if (!g) return;
    if (g.progressMode === "rollup") {
      const kids = await db.select({ progress: goals.progress, archivedAt: goals.archivedAt, status: goals.status }).from(goals).where(eq(goals.parentId, g.id));
      const p = progressFor("rollup", g, kids.map((k) => ({ progress: k.progress, archived: Boolean(k.archivedAt), status: k.status })));
      if (p !== g.progress) await db.update(goals).set({ progress: p, updatedAt: new Date() }).where(eq(goals.id, g.id));
    }
    id = g.parentId;
  }
}

async function addPerson(goalId: string, memberId: string, role: "contributor" | "follower") {
  await getDb()
    .insert(goalPeople)
    .values({ goalId, memberId, role })
    .onConflictDoUpdate({ target: [goalPeople.goalId, goalPeople.memberId], set: role === "contributor" ? { role } : { memberId } });
}

export async function createGoal(actor: Actor, input: GoalInput): Promise<{ id: string }> {
  const v = await viewerFor(actor);
  if (!v.canWrite) throw new ForbiddenError();
  validate(input);
  let depth = 0;
  let visibility = input.visibility;
  if (input.parentId) {
    const { g: parent, a } = await loadGoal(actor, input.parentId);
    if (!canManageGoal(v, a)) throw new ServiceError("Only people who manage the parent goal can add to it.", "parentId");
    if (parent.depth >= MAX_DEPTH) throw new ServiceError("Goals nest up to 3 levels.", "parentId");
    if (parent.archivedAt) throw new ServiceError("The parent goal is archived.", "parentId");
    depth = parent.depth + 1;
    visibility = capVisibility(visibility, parent.visibility);
  }
  if (input.teamId && !v.teamIds.has(input.teamId) && !v.isAdmin) throw new ServiceError("Choose one of your teams.", "teamId");
  if (visibility === "team" && !input.teamId) visibility = "private";
  const ownerInfo = await checkMember(actor, input.ownerMemberId);
  const { today } = await actorToday(actor);
  const [row] = await getDb()
    .insert(goals)
    .values({
      workspaceId: actor.workspaceId,
      parentId: input.parentId,
      depth,
      type: typeForDepth(depth, input.type),
      title: input.title,
      description: input.description,
      ownerMemberId: input.ownerMemberId,
      teamId: input.teamId,
      visibility,
      progressMode: input.progressMode,
      startValue: input.startValue,
      targetValue: input.targetValue,
      currentValue: input.progressMode === "metric" ? input.startValue : null,
      unit: input.unit,
      progress: 0,
      startDate: input.startDate ?? today,
      dueDate: input.dueDate,
      cadence: input.cadence,
      nextUpdateDue: nextUpdateDate(today, input.cadence),
      createdByMemberId: actor.memberId,
    })
    .returning({ id: goals.id });
  if (input.ownerMemberId !== actor.memberId) await addPerson(row.id, actor.memberId, "follower");
  await recomputeAncestors(input.parentId);
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "goal.created", targetType: "goal", targetId: row.id });
  if (input.ownerMemberId !== actor.memberId) {
    await notify({ workspaceId: actor.workspaceId, recipients: [input.ownerMemberId], type: "goal.added", title: `You own a new goal: ${input.title}`, body: `Set up by a teammate. ${ownerInfo.name}, post the first update when you're ready.`, path: `/goals/${row.id}`, actorMemberId: actor.memberId, teamId: input.teamId, dedupeKey: `goal-owner:${row.id}:${input.ownerMemberId}` });
  }
  return row;
}

export async function editGoal(actor: Actor, id: string, input: Omit<GoalInput, "parentId">): Promise<void> {
  const { g, v, a } = await loadGoal(actor, id);
  if (!canManageGoal(v, a)) throw new ForbiddenError();
  validate({ ...input, parentId: g.parentId });
  if (input.teamId && input.teamId !== g.teamId && !v.teamIds.has(input.teamId) && !v.isAdmin) throw new ServiceError("Choose one of your teams.", "teamId");
  await checkMember(actor, input.ownerMemberId);
  let visibility = input.visibility;
  if (g.parentId) {
    const [p] = await getDb().select({ visibility: goals.visibility }).from(goals).where(eq(goals.id, g.parentId)).limit(1);
    if (p) visibility = capVisibility(visibility, p.visibility);
  }
  if (visibility === "team" && !input.teamId) visibility = "private";
  const db = getDb();
  const kids = input.progressMode === "rollup" ? await db.select({ progress: goals.progress, archivedAt: goals.archivedAt, status: goals.status }).from(goals).where(eq(goals.parentId, g.id)) : [];
  const currentValue = input.progressMode === "metric" ? (g.currentValue ?? input.startValue) : g.currentValue;
  const progress = progressFor(input.progressMode, { startValue: input.startValue, targetValue: input.targetValue, currentValue, progress: g.progress }, kids.map((k) => ({ progress: k.progress, archived: Boolean(k.archivedAt), status: k.status })));
  const { today } = await actorToday(actor);
  await db
    .update(goals)
    .set({
      title: input.title,
      description: input.description,
      type: typeForDepth(g.depth, input.type),
      ownerMemberId: input.ownerMemberId,
      teamId: input.teamId,
      visibility,
      progressMode: input.progressMode,
      startValue: input.startValue,
      targetValue: input.targetValue,
      currentValue,
      unit: input.unit,
      progress,
      startDate: input.startDate,
      dueDate: input.dueDate,
      cadence: input.cadence,
      nextUpdateDue: input.cadence !== g.cadence ? nextUpdateDate(g.lastUpdateAt ? today : (g.startDate ?? today), input.cadence) : g.nextUpdateDue,
      updatedAt: new Date(),
    })
    .where(eq(goals.id, g.id));
  // Children can't be more visible than their parent.
  if (visibility !== "workspace") {
    const narrower: GoalVisibility[] = visibility === "private" ? ["team", "workspace"] : ["workspace"];
    await db.update(goals).set({ visibility }).where(and(eq(goals.parentId, g.id), inArray(goals.visibility, narrower)));
  }
  await recomputeAncestors(g.parentId);
  if (input.ownerMemberId !== g.ownerMemberId && input.ownerMemberId !== actor.memberId) {
    await notify({ workspaceId: actor.workspaceId, recipients: [input.ownerMemberId], type: "goal.added", title: `You now own: ${input.title}`, path: `/goals/${g.id}`, actorMemberId: actor.memberId, teamId: input.teamId, dedupeKey: `goal-owner:${g.id}:${input.ownerMemberId}` });
  }
}

export async function setArchived(actor: Actor, id: string, archived: boolean): Promise<void> {
  const { g, v, a } = await loadGoal(actor, id);
  if (!canManageGoal(v, a)) throw new ForbiddenError();
  await getDb().update(goals).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(goals.id, g.id));
  await recomputeAncestors(g.parentId);
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: archived ? "goal.archived" : "goal.restored", targetType: "goal", targetId: g.id });
}

export type UpdateInput = { body: string; status: GoalStatus; progress: number | null; currentValue: number | null; confidence: number | null; aiDrafted: boolean };

/**
 * Publishes an update (FR-044): it records status, progress and confidence at this moment, moves
 * the next due date, rolls progress up the tree, and notifies followers and stakeholder teams.
 */
export async function postUpdate(actor: Actor, id: string, input: UpdateInput): Promise<{ id: string }> {
  const { g, v, a } = await loadGoal(actor, id);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError("Only the goal's owner, contributors or managers can post updates.");
  if (g.archivedAt) throw new ServiceError("Restore the goal before posting an update.");
  if (input.body.trim().length < 3) throw new ServiceError("Write a short update.", "body");
  if (input.body.length > 10_000) throw new ServiceError("Keep updates under 10,000 characters.", "body");
  if (input.confidence !== null && (input.confidence < 1 || input.confidence > 10)) throw new ServiceError("Confidence is 1 to 10.", "confidence");
  const db = getDb();
  const currentValue = g.progressMode === "metric" ? (input.currentValue ?? g.currentValue) : g.currentValue;
  const kids = g.progressMode === "rollup" ? await db.select({ progress: goals.progress, archivedAt: goals.archivedAt, status: goals.status }).from(goals).where(eq(goals.parentId, g.id)) : [];
  const manual = input.status === "done" ? 100 : (input.progress ?? g.progress);
  const progress = progressFor(g.progressMode, { ...g, currentValue, progress: manual }, kids.map((k) => ({ progress: k.progress, archived: Boolean(k.archivedAt), status: k.status })));
  const { today } = await actorToday(actor);
  const now = new Date();
  const row = await db.transaction(async (tx) => {
    const [u] = await tx
      .insert(goalUpdates)
      .values({ goalId: g.id, workspaceId: actor.workspaceId, authorMemberId: actor.memberId, body: input.body.trim(), status: input.status, progress, currentValue, confidence: input.confidence, aiDrafted: input.aiDrafted, publishedAt: now })
      .returning({ id: goalUpdates.id });
    await tx
      .update(goals)
      .set({ status: input.status, progress, currentValue, confidence: input.confidence ?? g.confidence, lastUpdateAt: now, nextUpdateDue: input.status === "done" ? null : nextUpdateDate(today, g.cadence), updatedAt: now })
      .where(eq(goals.id, g.id));
    return u;
  });
  await recomputeAncestors(g.parentId);
  await distribute(actor, g, a, row.id, input);
  if (g.visibility === "workspace") await emitEvent(actor.workspaceId, "goal.updated", { goal_id: g.id, update_id: row.id, title: g.title, status: input.status, progress: Math.round(progress), confidence: input.confidence });
  return row;
}

/** Followers, contributors, the owner and stakeholder teams, filtered to people who can see the goal. */
async function distribute(actor: Actor, g: GoalRow, a: GoalAccess, updateId: string, input: UpdateInput) {
  const db = getDb();
  const [people, stakeholderMembers] = await Promise.all([
    db.select({ memberId: goalPeople.memberId }).from(goalPeople).where(eq(goalPeople.goalId, g.id)),
    a.stakeholderTeamIds.length ? db.select({ memberId: teamMembers.memberId }).from(teamMembers).where(inArray(teamMembers.teamId, a.stakeholderTeamIds)) : Promise.resolve([]),
  ]);
  const candidates = [...new Set([g.ownerMemberId, ...people.map((p) => p.memberId), ...stakeholderMembers.map((m) => m.memberId)])].filter((m) => m !== actor.memberId);
  if (!candidates.length) return;
  const teamsOf = await db.select({ memberId: teamMembers.memberId, teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), inArray(teamMembers.memberId, candidates)));
  const recipients = candidates.filter((m) => canSeeGoal({ memberId: m, teamIds: new Set(teamsOf.filter((t) => t.memberId === m).map((t) => t.teamId)), isAdmin: false, canWrite: false, leadOf: new Set() }, a));
  const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
  const text = markdownToText(input.body);
  await notify({
    workspaceId: actor.workspaceId,
    recipients,
    type: "goal.update",
    title: `${me?.name ?? "A teammate"} updated “${g.title}”: ${STATUS_LABELS[input.status]}`,
    body: text.slice(0, 300),
    lines: text.split("\n").slice(0, 6),
    path: `/goals/${g.id}`,
    actorMemberId: actor.memberId,
    teamId: g.teamId,
    dedupeKey: `goal-update:${updateId}`,
  });
}

// Milestones ----------------------------------------------------------------------------------

async function manageable(actor: Actor, id: string) {
  const r = await loadGoal(actor, id);
  if (!canManageGoal(r.v, r.a)) throw new ForbiddenError();
  return r;
}

export async function addMilestone(actor: Actor, goalId: string, title: string, dueOn: string | null): Promise<void> {
  const { g } = await manageable(actor, goalId);
  if (title.length < 2 || title.length > 160) throw new ServiceError("Use 2 to 160 characters.", "title");
  const db = getDb();
  const n = (await db.select({ id: goalMilestones.id }).from(goalMilestones).where(eq(goalMilestones.goalId, g.id))).length;
  if (n >= 30) throw new ServiceError("A goal can have up to 30 milestones.", "title");
  await db.insert(goalMilestones).values({ goalId: g.id, title, dueOn, position: n });
}

export async function milestoneOp(actor: Actor, goalId: string, milestoneId: string, op: "done" | "undone" | "delete"): Promise<void> {
  const { g } = await manageable(actor, goalId);
  const where = and(eq(goalMilestones.id, milestoneId), eq(goalMilestones.goalId, g.id));
  if (op === "delete") await getDb().delete(goalMilestones).where(where);
  else await getDb().update(goalMilestones).set({ doneAt: op === "done" ? new Date() : null }).where(where);
}

// People and stakeholder teams ----------------------------------------------------------------

export async function setFollowing(actor: Actor, goalId: string, follow: boolean): Promise<void> {
  const { g } = await loadGoal(actor, goalId);
  if (follow) await addPerson(g.id, actor.memberId, "follower");
  else await getDb().delete(goalPeople).where(and(eq(goalPeople.goalId, g.id), eq(goalPeople.memberId, actor.memberId), eq(goalPeople.role, "follower")));
}

export async function addContributor(actor: Actor, goalId: string, memberId: string): Promise<void> {
  const { g } = await manageable(actor, goalId);
  await checkMember(actor, memberId);
  await addPerson(g.id, memberId, "contributor");
  if (memberId !== actor.memberId) {
    await notify({ workspaceId: actor.workspaceId, recipients: [memberId], type: "goal.added", title: `You're a contributor on “${g.title}”`, body: "You can post updates to it.", path: `/goals/${g.id}`, actorMemberId: actor.memberId, teamId: g.teamId, dedupeKey: `goal-contrib:${g.id}:${memberId}` });
  }
}

export async function removePerson(actor: Actor, goalId: string, memberId: string): Promise<void> {
  const { g } = await manageable(actor, goalId);
  await getDb().delete(goalPeople).where(and(eq(goalPeople.goalId, g.id), eq(goalPeople.memberId, memberId)));
}

export async function setStakeholderTeams(actor: Actor, goalId: string, teamIds: string[]): Promise<void> {
  const { g } = await manageable(actor, goalId);
  const db = getDb();
  const valid = teamIds.length ? await db.select({ id: teams.id }).from(teams).where(and(eq(teams.workspaceId, actor.workspaceId), inArray(teams.id, teamIds))) : [];
  await db.transaction(async (tx) => {
    await tx.delete(goalStakeholderTeams).where(eq(goalStakeholderTeams.goalId, g.id));
    if (valid.length) await tx.insert(goalStakeholderTeams).values(valid.filter((t) => t.id !== g.teamId).map((t) => ({ goalId: g.id, teamId: t.id })));
  });
}

// Linking work (FR-030, FR-043) ----------------------------------------------------------------

export async function linkActivity(actor: Actor, goalId: string, activityId: string): Promise<void> {
  const { g, v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError("Only the goal's owner, contributors or managers can link work to it.");
  const [act] = await getDb().select({ id: activities.id }).from(activities).where(and(eq(activities.id, activityId), visibleTo(actor, [...v.teamIds]))).limit(1);
  if (!act) throw new ServiceError("That work item doesn't exist or you can't see it.");
  await getDb()
    .insert(recordLinks)
    .values({ workspaceId: actor.workspaceId, ...GOAL_LINK, fromId: g.id, toId: act.id, confirmedAt: new Date(), createdBy: actor.userId })
    // Linking by hand also confirms a pending or dismissed suggestion for the same pair.
    .onConflictDoUpdate({ target: [recordLinks.workspaceId, recordLinks.fromType, recordLinks.fromId, recordLinks.toType, recordLinks.toId, recordLinks.linkType], set: { confirmedAt: new Date(), createdBy: actor.userId } });
}

export async function unlinkActivity(actor: Actor, goalId: string, activityId: string): Promise<void> {
  const { g, v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError();
  // Kept as "dismissed" so link suggestions don't offer it again.
  await getDb()
    .update(recordLinks)
    .set({ confirmedAt: null, suggestedBy: "dismissed" })
    .where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.fromId, g.id), eq(recordLinks.toType, GOAL_LINK.toType), eq(recordLinks.toId, activityId)));
}

/** Goals this person can link work to (for an activity's "Link to a goal"). */
export async function linkableGoals(actor: Actor): Promise<{ id: string; title: string }[]> {
  const [all, v] = await Promise.all([visibleGoals(actor), viewerFor(actor)]);
  const access = await accessFor(all);
  return all.filter((g) => canUpdateGoal(v, access.get(g.id)!)).map((g) => ({ id: g.id, title: g.title }));
}

/** Goals an activity supports, limited to goals the actor can see. */
export async function goalsForActivity(actor: Actor, activityId: string): Promise<{ id: string; title: string; progress: number; status: GoalStatus }[]> {
  const links = await getDb()
    .select({ goalId: recordLinks.fromId })
    .from(recordLinks)
    .where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.toType, GOAL_LINK.toType), eq(recordLinks.toId, activityId), isNotNull(recordLinks.confirmedAt)));
  if (!links.length) return [];
  const ids = new Set(links.map((l) => l.goalId));
  return (await visibleGoals(actor)).filter((g) => ids.has(g.id)).map((g) => ({ id: g.id, title: g.title, progress: g.progress, status: g.status }));
}

export async function jumpGoals(actor: Actor): Promise<{ id: string; title: string }[]> {
  return (await visibleGoals(actor)).slice(0, 100).map((g) => ({ id: g.id, title: g.title }));
}

export async function goalPeopleOptions(actor: Actor): Promise<{ memberId: string; name: string }[]> {
  return getDb()
    .select({ memberId: workspaceMembers.id, name: user.name })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human")))
    .orderBy(asc(user.name))
    .limit(500);
}

// Cadence reminders (FR-084), from maintenance.daily ----------------------------------------------

/** Notifies owners whose goal update is due today or overdue. One reminder per due date. */
export async function goalUpdateReminders(today = new Date().toISOString().slice(0, 10)): Promise<number> {
  const due = await getDb()
    .select({ id: goals.id, workspaceId: goals.workspaceId, title: goals.title, ownerMemberId: goals.ownerMemberId, teamId: goals.teamId, nextUpdateDue: goals.nextUpdateDue })
    .from(goals)
    .where(and(isNull(goals.archivedAt), ne(goals.status, "done"), ne(goals.cadence, "none"), lte(goals.nextUpdateDue, today)))
    .limit(500);
  let sent = 0;
  for (const g of due) {
    sent += await notify({
      workspaceId: g.workspaceId,
      recipients: [g.ownerMemberId],
      type: "goal.update_due",
      title: `Update due: ${g.title}`,
      body: "Two minutes: what moved, how confident you are, and anything blocking it.",
      path: `/goals/${g.id}#update`,
      teamId: g.teamId,
      dedupeKey: `goal-due:${g.id}:${g.nextUpdateDue}`,
    });
  }
  return sent;
}
