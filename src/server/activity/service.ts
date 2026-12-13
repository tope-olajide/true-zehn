import { emitEvent } from "@/server/api/webhooks";
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/server/db";
import {
  activities,
  briefItemStates,
  focusItems,
  projects,
  recordLinks,
  teamMembers,
  teams,
  user,
  workspaceMembers,
  type ActivityKind,
  type ActivityVisibility,
} from "@/server/db/schema";
import { assertCan, can, ForbiddenError } from "@/server/authz/policy";
import { slugify } from "@/server/auth/rules";
import { canSeeActivity, type BriefActivity } from "@/server/brief/rules";
import { ServiceError } from "@/server/errors";
import { notifyForActivity } from "@/server/notifications/emit";
import type { Actor } from "@/server/workspaces/service";

export async function myTeams(actor: Actor): Promise<{ id: string; name: string }[]> {
  return getDb()
    .select({ id: teams.id, name: teams.name })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)))
    .orderBy(asc(teams.name));
}

/** SQL twin of canSeeActivity: the filter runs in the database, and the pure check runs again before display. */
export function visibleTo(actor: Actor, teamIds: string[]): SQL {
  return and(
    eq(activities.workspaceId, actor.workspaceId),
    or(
      eq(activities.actorMemberId, actor.memberId),
      eq(activities.visibility, "workspace"),
      teamIds.length ? and(eq(activities.visibility, "team"), inArray(activities.teamId, teamIds)) : sql`false`,
    ),
  )!;
}

export type CaptureInput = {
  kind: ActivityKind;
  title: string;
  body: string | null;
  url: string | null;
  teamId: string | null;
  projectId: string | null;
  newProjectName: string | null;
  visibility: ActivityVisibility;
  assigneeMemberId: string | null;
  dueOn: string | null;
  followsUpId: string | null;
  idempotencyKey: string;
};

/** Manual capture ("Log work"). Retried submissions with the same key insert once (FR-026). */
export async function captureActivity(actor: Actor, input: CaptureInput): Promise<{ id: string; duplicate: boolean }> {
  assertCan(actor.role, "content.write");
  const db = getDb();
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  if (input.teamId && !teamIds.includes(input.teamId)) throw new ServiceError("Choose one of your teams.", "teamId");
  if (input.visibility === "team" && !input.teamId) throw new ServiceError("Choose a team, or share with the whole workspace.", "visibility");
  if (input.assigneeMemberId) {
    const [m] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, input.assigneeMemberId), eq(workspaceMembers.status, "active")))
      .limit(1);
    if (!m) throw new ServiceError("Choose someone from this workspace.", "assigneeMemberId");
  }
  let projectId = input.projectId;
  if (projectId) {
    const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, actor.workspaceId), eq(projects.id, projectId))).limit(1);
    if (!p) throw new ServiceError("Choose a project from this workspace.", "projectId");
  }
  if (input.followsUpId) {
    const [f] = await db.select({ id: activities.id }).from(activities).where(and(eq(activities.id, input.followsUpId), visibleTo(actor, teamIds))).limit(1);
    if (!f) throw new ServiceError("Choose an item you can see.", "followsUpId");
  }

  const result = await db.transaction(async (tx) => {
    if (!projectId && input.newProjectName) projectId = (await createProjectTx(tx, actor, input.newProjectName, input.teamId)).id;
    const [row] = await tx
      .insert(activities)
      .values({
        workspaceId: actor.workspaceId,
        actorMemberId: actor.memberId,
        teamId: input.teamId,
        projectId,
        source: "manual",
        kind: input.kind,
        title: input.title,
        body: input.body,
        url: input.url,
        visibility: input.visibility,
        assigneeMemberId: input.kind === "blocker" || input.kind === "action" ? input.assigneeMemberId : null,
        dueOn: input.kind === "action" ? input.dueOn : null,
        idempotencyKey: `manual:${input.idempotencyKey}`,
      })
      .onConflictDoNothing({ target: [activities.workspaceId, activities.idempotencyKey] })
      .returning({ id: activities.id });
    if (!row) {
      const [existing] = await tx
        .select({ id: activities.id })
        .from(activities)
        .where(and(eq(activities.workspaceId, actor.workspaceId), eq(activities.idempotencyKey, `manual:${input.idempotencyKey}`)))
        .limit(1);
      return { id: existing.id, duplicate: true };
    }
    if (input.followsUpId) {
      await tx
        .insert(recordLinks)
        .values({ workspaceId: actor.workspaceId, fromType: "activity", fromId: row.id, toType: "activity", toId: input.followsUpId, linkType: "follows_up", confirmedAt: new Date(), createdBy: actor.userId })
        .onConflictDoNothing();
    }
    return { id: row.id, duplicate: false };
  });
  if (!result.duplicate) {
    const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
    await notifyForActivity({ id: result.id, workspaceId: actor.workspaceId, kind: input.kind, title: input.title, actorMemberId: actor.memberId, actorName: me?.name ?? "A teammate", teamId: input.teamId, visibility: input.visibility, assigneeMemberId: input.assigneeMemberId });
    // Outbound webhooks only ever carry workspace-visible records.
    if (input.visibility === "workspace") await emitEvent(actor.workspaceId, "activity.created", { id: result.id, kind: input.kind, title: input.title, url: input.url, source: "manual", actor: me?.name ?? null, occurred_at: new Date().toISOString() });
  }
  return result;
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

async function createProjectTx(tx: Tx, actor: Actor, name: string, teamId: string | null) {
  const base = slugify(name) || "project";
  const taken = new Set((await tx.select({ slug: projects.slug }).from(projects).where(eq(projects.workspaceId, actor.workspaceId))).map((p) => p.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  const [p] = await tx.insert(projects).values({ workspaceId: actor.workspaceId, teamId, name, slug, createdBy: actor.userId }).returning({ id: projects.id });
  return p;
}

export async function listProjects(actor: Actor): Promise<{ id: string; name: string }[]> {
  return getDb()
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(and(eq(projects.workspaceId, actor.workspaceId), eq(projects.status, "active")))
    .orderBy(asc(projects.name));
}

export const assignee = alias(workspaceMembers, "assignee");
const assigneeUser = alias(user, "assignee_user");

const columns = {
  id: activities.id,
  kind: activities.kind,
  title: activities.title,
  body: activities.body,
  url: activities.url,
  actorMemberId: activities.actorMemberId,
  actorName: user.name,
  actorUsername: user.username,
  actorType: user.memberType,
  teamId: activities.teamId,
  teamName: teams.name,
  projectName: projects.name,
  visibility: activities.visibility,
  assigneeMemberId: activities.assigneeMemberId,
  assigneeName: assigneeUser.name,
  dueOn: activities.dueOn,
  resolvedAt: activities.resolvedAt,
  occurredAt: activities.occurredAt,
  createdAt: activities.createdAt,
  source: activities.source,
  externalId: activities.externalId,
};

export function baseQuery() {
  return getDb()
    .select(columns)
    .from(activities)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(teams, eq(teams.id, activities.teamId))
    .leftJoin(projects, eq(projects.id, activities.projectId))
    .leftJoin(assignee, eq(assignee.id, activities.assigneeMemberId))
    .leftJoin(assigneeUser, eq(assigneeUser.id, assignee.userId));
}

export type BriefData = {
  activities: BriefActivity[];
  states: Map<string, "reviewed" | "dismissed">;
  teams: { id: string; name: string }[];
  focus: { id: string; text: string; doneAt: Date | null }[];
};

/** Everything the brief needs in four queries: recent visible work plus anything still open. */
export async function briefData(actor: Actor, since: Date): Promise<BriefData> {
  const db = getDb();
  const mine = await myTeams(actor);
  const teamIds = mine.map((t) => t.id);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const from = since < weekAgo ? since : weekAgo;
  const [rows, states, focus] = await Promise.all([
    baseQuery()
      .where(
        and(
          visibleTo(actor, teamIds),
          or(gte(activities.occurredAt, from), and(inArray(activities.kind, ["blocker", "action"]), isNull(activities.resolvedAt))),
        ),
      )
      .orderBy(desc(activities.occurredAt))
      .limit(500),
    db.select({ activityId: briefItemStates.activityId, state: briefItemStates.state }).from(briefItemStates).where(eq(briefItemStates.memberId, actor.memberId)),
    db
      .select({ id: focusItems.id, text: focusItems.text, doneAt: focusItems.doneAt })
      .from(focusItems)
      .where(and(eq(focusItems.workspaceId, actor.workspaceId), eq(focusItems.memberId, actor.memberId)))
      .orderBy(asc(focusItems.position), asc(focusItems.createdAt)),
  ]);
  const viewer = { memberId: actor.memberId, teamIds: new Set(teamIds) };
  return {
    activities: rows.filter((r) => canSeeActivity(viewer, r)),
    states: new Map(states.map((s) => [s.activityId, s.state])),
    teams: mine,
    focus,
  };
}

export type Evidence = Awaited<ReturnType<typeof baseQuery>>[number] & {
  links: { linkType: string; direction: "to" | "from"; id: string; title: string; kind: string }[];
  canResolve: boolean;
};

/** The full record behind a brief item, with its linked records the actor can see. Null if not visible. */
export async function getEvidence(actor: Actor, id: string): Promise<Evidence | null> {
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  const [row] = await baseQuery().where(and(eq(activities.id, id), visibleTo(actor, teamIds))).limit(1);
  if (!row) return null;
  const db = getDb();
  const links = await db
    .select({ fromId: recordLinks.fromId, toId: recordLinks.toId, linkType: recordLinks.linkType })
    .from(recordLinks)
    .where(and(eq(recordLinks.workspaceId, actor.workspaceId), or(eq(recordLinks.fromId, id), eq(recordLinks.toId, id))));
  const otherIds = links.map((l) => (l.fromId === id ? l.toId : l.fromId));
  const others = otherIds.length
    ? await db
        .select({ id: activities.id, title: activities.title, kind: activities.kind })
        .from(activities)
        .where(and(inArray(activities.id, otherIds), visibleTo(actor, teamIds)))
    : [];
  const byId = new Map(others.map((o) => [o.id, o]));
  return {
    ...row,
    links: links.flatMap((l) => {
      const other = byId.get(l.fromId === id ? l.toId : l.fromId);
      return other ? [{ linkType: l.linkType, direction: l.fromId === id ? ("to" as const) : ("from" as const), ...other }] : [];
    }),
    canResolve: (row.kind === "blocker" || row.kind === "action") && canResolve(actor, row),
  };
}

function canResolve(actor: Actor, row: { actorMemberId: string; assigneeMemberId: string | null }): boolean {
  return row.actorMemberId === actor.memberId || row.assigneeMemberId === actor.memberId || can(actor.role, "members.manage");
}

/** Marks a blocker or action resolved (or reopens it). Author, assignee, or an admin. */
export async function setResolved(actor: Actor, id: string, resolved: boolean): Promise<void> {
  const ev = await getEvidence(actor, id);
  if (!ev) throw new ServiceError("That item doesn't exist or you can't see it.");
  if (!ev.canResolve) throw new ForbiddenError();
  await getDb()
    .update(activities)
    .set({ resolvedAt: resolved ? new Date() : null })
    .where(and(eq(activities.workspaceId, actor.workspaceId), eq(activities.id, id)));
}

/** Per-person "reviewed" / "dismissed" marks. Pass null to clear. */
export async function setBriefItemState(actor: Actor, id: string, state: "reviewed" | "dismissed" | null, reason: string | null): Promise<void> {
  const ev = await getEvidence(actor, id);
  if (!ev) throw new ServiceError("That item doesn't exist or you can't see it.");
  const db = getDb();
  if (!state) {
    await db.delete(briefItemStates).where(and(eq(briefItemStates.memberId, actor.memberId), eq(briefItemStates.activityId, id)));
    return;
  }
  await db
    .insert(briefItemStates)
    .values({ memberId: actor.memberId, activityId: id, state, reason })
    .onConflictDoUpdate({ target: [briefItemStates.memberId, briefItemStates.activityId], set: { state, reason, updatedAt: new Date() } });
}

const FOCUS_MAX = 7;

export async function addFocus(actor: Actor, text: string): Promise<void> {
  const db = getDb();
  const rows = await db
    .select({ position: focusItems.position, doneAt: focusItems.doneAt })
    .from(focusItems)
    .where(and(eq(focusItems.workspaceId, actor.workspaceId), eq(focusItems.memberId, actor.memberId)));
  if (rows.filter((r) => !r.doneAt).length >= FOCUS_MAX) throw new ServiceError(`Keep your focus to ${FOCUS_MAX} items or fewer.`, "text");
  const position = rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
  await db.insert(focusItems).values({ workspaceId: actor.workspaceId, memberId: actor.memberId, text, position });
}

/** done / undone / up / down / delete on one of the actor's own focus items. */
export async function updateFocus(actor: Actor, id: string, op: "done" | "undone" | "up" | "down" | "delete"): Promise<void> {
  const db = getDb();
  const own = and(eq(focusItems.workspaceId, actor.workspaceId), eq(focusItems.memberId, actor.memberId));
  if (op === "delete") return void (await db.delete(focusItems).where(and(own, eq(focusItems.id, id))));
  if (op === "done" || op === "undone") return void (await db.update(focusItems).set({ doneAt: op === "done" ? new Date() : null }).where(and(own, eq(focusItems.id, id))));
  const list = await db.select({ id: focusItems.id }).from(focusItems).where(own).orderBy(asc(focusItems.position), asc(focusItems.createdAt));
  const i = list.findIndex((f) => f.id === id);
  const j = op === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.transaction(async (tx) => {
    for (const [pos, f] of list.entries()) await tx.update(focusItems).set({ position: pos }).where(and(own, eq(focusItems.id, f.id)));
  });
}

/** Recent items the actor can see, for "Follows up on" in the capture form. */
export async function recentForLinking(actor: Actor): Promise<{ id: string; title: string }[]> {
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  return getDb()
    .select({ id: activities.id, title: activities.title })
    .from(activities)
    .where(and(visibleTo(actor, teamIds), gte(activities.occurredAt, new Date(Date.now() - 14 * 86_400_000))))
    .orderBy(desc(activities.occurredAt))
    .limit(20);
}
