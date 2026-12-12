import "server-only";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { teamMembers, teams, user, workspaceMembers, type TeamVisibility, type WorkspaceRole } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/emit";
import { assertCan, canManageTeam, canSeeTeam, ForbiddenError } from "@/server/authz/policy";
import { slugify } from "@/server/auth/rules";
import { ServiceError } from "@/server/errors";
import type { Actor } from "@/server/workspaces/service";
import { parentProblem } from "./tree";

export type TeamSummary = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: TeamVisibility;
  parentTeamId: string | null;
  memberCount: number;
  myRole: "lead" | "member" | null;
  canManage: boolean;
};

export type TeamMemberRow = {
  memberId: string;
  userId: string;
  name: string;
  username: string | null;
  title: string | null;
  avatarKey: string | null;
  timezone: string | null;
  teamRole: "lead" | "member";
  workspaceRole: WorkspaceRole;
  memberType: string;
};

/** Every team the actor may see in their workspace, with counts and the actor's own team role. */
export async function listTeams(actor: Actor): Promise<TeamSummary[]> {
  const db = getDb();
  const [rows, counts, mine] = await Promise.all([
    db.select().from(teams).where(eq(teams.workspaceId, actor.workspaceId)).orderBy(asc(teams.name)),
    db
      .select({ teamId: teamMembers.teamId, n: count() })
      .from(teamMembers)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, teamMembers.memberId))
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active")))
      .groupBy(teamMembers.teamId),
    db
      .select({ teamId: teamMembers.teamId, role: teamMembers.role })
      .from(teamMembers)
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId))),
  ]);
  const countBy = new Map(counts.map((c) => [c.teamId, c.n]));
  const roleBy = new Map(mine.map((m) => [m.teamId, m.role]));
  return rows
    .filter((t) => canSeeTeam(actor.role, t.visibility, roleBy.has(t.id)))
    .map((t) => {
      const myRole = roleBy.get(t.id) ?? null;
      return {
        id: t.id,
        name: t.name,
        slug: t.slug,
        description: t.description,
        visibility: t.visibility,
        parentTeamId: t.parentTeamId,
        memberCount: countBy.get(t.id) ?? 0,
        myRole,
        canManage: canManageTeam(actor.role, myRole),
      };
    });
}

export async function listTeamMembers(actor: Actor, teamId: string): Promise<TeamMemberRow[]> {
  return getDb()
    .select({
      memberId: workspaceMembers.id,
      userId: user.id,
      name: user.name,
      username: user.username,
      title: workspaceMembers.title,
      avatarKey: workspaceMembers.avatarKey,
      timezone: workspaceMembers.timezone,
      teamRole: teamMembers.role,
      workspaceRole: workspaceMembers.role,
      memberType: user.memberType,
    })
    .from(teamMembers)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, teamMembers.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(
      and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.teamId, teamId), eq(workspaceMembers.status, "active")),
    )
    .orderBy(asc(user.name));
}

/** A visible team by slug, or null (private teams the actor can't see look like they don't exist). */
export async function getTeamBySlug(actor: Actor, slug: string): Promise<TeamSummary | null> {
  const all = await listTeams(actor);
  return all.find((t) => t.slug === slug) ?? null;
}

async function requireTeam(actor: Actor, teamId: string) {
  const team = (await listTeams(actor)).find((t) => t.id === teamId);
  if (!team) throw new ServiceError("That team doesn't exist or you can't see it.");
  return team;
}

async function allTeamNodes(workspaceId: string) {
  return getDb().select({ id: teams.id, parentTeamId: teams.parentTeamId }).from(teams).where(eq(teams.workspaceId, workspaceId));
}

async function uniqueTeamSlug(workspaceId: string, name: string, exceptId?: string): Promise<string> {
  const base = slugify(name) || "team";
  const taken = new Set(
    (await getDb().select({ id: teams.id, slug: teams.slug }).from(teams).where(eq(teams.workspaceId, workspaceId)))
      .filter((t) => t.id !== exceptId)
      .map((t) => t.slug),
  );
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

export type TeamInput = { name: string; description?: string | null; visibility: TeamVisibility; parentTeamId: string | null };

async function checkParent(actor: Actor, teamId: string | null, parentTeamId: string | null) {
  if (!parentTeamId) return;
  // The parent must be a team the actor can see in this workspace.
  const visible = await listTeams(actor);
  if (!visible.some((t) => t.id === parentTeamId)) throw new ServiceError("Choose a team from this workspace.", "parentTeamId");
  const problem = parentProblem(await allTeamNodes(actor.workspaceId), teamId, parentTeamId);
  if (problem) throw new ServiceError(problem, "parentTeamId");
}

/** Creates a team; the creator becomes its lead. Team leads, admins and owners only. */
export async function createTeam(actor: Actor, input: TeamInput): Promise<{ id: string; slug: string }> {
  assertCan(actor.role, "teams.create");
  await checkParent(actor, null, input.parentTeamId);
  const slug = await uniqueTeamSlug(actor.workspaceId, input.name);
  return getDb().transaction(async (tx) => {
    const [team] = await tx
      .insert(teams)
      .values({
        workspaceId: actor.workspaceId,
        name: input.name,
        slug,
        description: input.description || null,
        visibility: input.visibility,
        parentTeamId: input.parentTeamId,
        createdBy: actor.userId,
      })
      .returning({ id: teams.id, slug: teams.slug });
    await tx.insert(teamMembers).values({ workspaceId: actor.workspaceId, teamId: team.id, memberId: actor.memberId, role: "lead" });
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "team.created",
      targetType: "team",
      targetId: team.id,
      metadata: { name: input.name, visibility: input.visibility },
    });
    return team;
  });
}

export async function updateTeam(actor: Actor, teamId: string, input: TeamInput): Promise<{ slug: string }> {
  const team = await requireTeam(actor, teamId);
  if (!team.canManage) throw new ForbiddenError();
  await checkParent(actor, teamId, input.parentTeamId);
  const slug = input.name === team.name ? team.slug : await uniqueTeamSlug(actor.workspaceId, input.name, teamId);
  await getDb().transaction(async (tx) => {
    await tx
      .update(teams)
      .set({
        name: input.name,
        slug,
        description: input.description || null,
        visibility: input.visibility,
        parentTeamId: input.parentTeamId,
        updatedAt: new Date(),
      })
      .where(and(eq(teams.id, teamId), eq(teams.workspaceId, actor.workspaceId)));
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "team.updated",
      targetType: "team",
      targetId: teamId,
      metadata: { name: input.name, visibility: input.visibility, parentTeamId: input.parentTeamId },
    });
  });
  return { slug };
}

/** Deletes a team. Its sub-teams move up to the deleted team's parent. */
export async function deleteTeam(actor: Actor, teamId: string): Promise<void> {
  const team = await requireTeam(actor, teamId);
  if (!team.canManage) throw new ForbiddenError();
  await getDb().transaction(async (tx) => {
    await tx
      .update(teams)
      .set({ parentTeamId: team.parentTeamId, updatedAt: new Date() })
      .where(and(eq(teams.workspaceId, actor.workspaceId), eq(teams.parentTeamId, teamId)));
    await tx.delete(teams).where(and(eq(teams.id, teamId), eq(teams.workspaceId, actor.workspaceId)));
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "team.deleted",
      targetType: "team",
      targetId: teamId,
      metadata: { name: team.name },
    });
  });
}

/** Joins an open team. Private teams are joined only when a lead or admin adds you. */
export async function joinTeam(actor: Actor, teamId: string): Promise<void> {
  assertCan(actor.role, "teams.join");
  const team = await requireTeam(actor, teamId);
  if (team.myRole) return;
  if (team.visibility !== "open") throw new ServiceError("Private teams are joined by invitation from a lead or admin.");
  await getDb().transaction(async (tx) => {
    await tx
      .insert(teamMembers)
      .values({ workspaceId: actor.workspaceId, teamId, memberId: actor.memberId, role: "member" })
      .onConflictDoNothing();
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "team.joined", targetType: "team", targetId: teamId });
  });
}

export async function leaveTeam(actor: Actor, teamId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const removed = await tx
      .delete(teamMembers)
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.teamId, teamId), eq(teamMembers.memberId, actor.memberId)))
      .returning({ id: teamMembers.id });
    if (removed.length)
      await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "team.left", targetType: "team", targetId: teamId });
  });
}

/** Active workspace members (by member id) that belong to the actor's workspace. */
async function activeMembersIn(workspaceId: string, memberIds: string[]): Promise<string[]> {
  if (!memberIds.length) return [];
  const rows = await getDb()
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.status, "active"), inArray(workspaceMembers.id, memberIds)));
  return rows.map((r) => r.id);
}

export async function addTeamMember(actor: Actor, teamId: string, memberId: string, role: "lead" | "member"): Promise<void> {
  const team = await requireTeam(actor, teamId);
  if (!team.canManage) throw new ForbiddenError();
  const [ok] = await activeMembersIn(actor.workspaceId, [memberId]);
  if (!ok) throw new ServiceError("Choose someone from this workspace.", "memberId");
  await getDb().transaction(async (tx) => {
    await tx
      .insert(teamMembers)
      .values({ workspaceId: actor.workspaceId, teamId, memberId, role })
      .onConflictDoUpdate({ target: [teamMembers.teamId, teamMembers.memberId], set: { role } });
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "team.member_added",
      targetType: "team",
      targetId: teamId,
      metadata: { memberId, role },
    });
  });
  await notify({ workspaceId: actor.workspaceId, recipients: [memberId], type: "team.added", title: `You were added to ${team.name}${role === "lead" ? " as lead" : ""}`, path: `/people/teams/${team.slug}`, actorMemberId: actor.memberId, teamId, dedupeKey: `team-added:${teamId}:${memberId}:${Date.now()}` }).catch(() => 0);
}

export async function setTeamMemberRole(actor: Actor, teamId: string, memberId: string, role: "lead" | "member"): Promise<void> {
  const team = await requireTeam(actor, teamId);
  if (!team.canManage) throw new ForbiddenError();
  await getDb().transaction(async (tx) => {
    const changed = await tx
      .update(teamMembers)
      .set({ role })
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.teamId, teamId), eq(teamMembers.memberId, memberId)))
      .returning({ id: teamMembers.id });
    if (!changed.length) throw new ServiceError("That person isn't on this team.");
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "team.member_role_changed",
      targetType: "team",
      targetId: teamId,
      metadata: { memberId, role },
    });
  });
}

export async function removeTeamMember(actor: Actor, teamId: string, memberId: string): Promise<void> {
  if (memberId === actor.memberId) return leaveTeam(actor, teamId);
  const team = await requireTeam(actor, teamId);
  if (!team.canManage) throw new ForbiddenError();
  await getDb().transaction(async (tx) => {
    await tx
      .delete(teamMembers)
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.teamId, teamId), eq(teamMembers.memberId, memberId)));
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "team.member_removed",
      targetType: "team",
      targetId: teamId,
      metadata: { memberId },
    });
  });
}
