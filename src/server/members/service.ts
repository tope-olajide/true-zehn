import "server-only";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { teamMembers, teams, user, workspaceMembers, type WorkingHours, type WorkspaceRole } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/emit";
import { assertCan, can, canManageMember, canSeeTeam, ForbiddenError, roleLabels } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import type { Actor } from "@/server/workspaces/service";

export type MemberTeam = { id: string; name: string; slug: string; role: "lead" | "member" };

export type MemberRow = {
  memberId: string;
  userId: string;
  name: string;
  username: string | null;
  title: string | null;
  avatarKey: string | null;
  timezone: string | null;
  role: WorkspaceRole;
  status: "active" | "disabled";
  memberType: string;
  joinedAt: Date;
  managerMemberId: string | null;
  teams: MemberTeam[];
};

export type MemberProfile = MemberRow & {
  bio: string | null;
  locale: string | null;
  workingHours: WorkingHours | null;
  jobRole: string | null;
  manager: { memberId: string; name: string; username: string | null } | null;
};

const memberColumns = {
  memberId: workspaceMembers.id,
  userId: user.id,
  name: user.name,
  username: user.username,
  title: workspaceMembers.title,
  avatarKey: workspaceMembers.avatarKey,
  timezone: workspaceMembers.timezone,
  role: workspaceMembers.role,
  status: workspaceMembers.status,
  memberType: user.memberType,
  joinedAt: workspaceMembers.joinedAt,
  managerMemberId: workspaceMembers.managerMemberId,
};

/** Team memberships for the given members, limited to teams the actor may see (private teams stay hidden). */
async function visibleTeamsFor(actor: Actor, memberIds: string[]): Promise<Map<string, MemberTeam[]>> {
  const out = new Map<string, MemberTeam[]>();
  if (!memberIds.length) return out;
  const db = getDb();
  const [rows, mine] = await Promise.all([
    db
      .select({
        memberId: teamMembers.memberId,
        id: teams.id,
        name: teams.name,
        slug: teams.slug,
        visibility: teams.visibility,
        role: teamMembers.role,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), inArray(teamMembers.memberId, memberIds)))
      .orderBy(asc(teams.name)),
    db
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId))),
  ]);
  const myTeams = new Set(mine.map((m) => m.teamId));
  for (const r of rows) {
    if (!canSeeTeam(actor.role, r.visibility, myTeams.has(r.id))) continue;
    const list = out.get(r.memberId) ?? [];
    list.push({ id: r.id, name: r.name, slug: r.slug, role: r.role });
    out.set(r.memberId, list);
  }
  return out;
}

/** Members of the actor's workspace. Disabled members are listed only for people who can manage members. */
export async function listMembers(actor: Actor): Promise<MemberRow[]> {
  assertCan(actor.role, "members.view");
  const showDisabled = can(actor.role, "members.manage");
  const rows = await getDb()
    .select(memberColumns)
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), showDisabled ? undefined : eq(workspaceMembers.status, "active")))
    .orderBy(asc(user.name));
  const teamsBy = await visibleTeamsFor(actor, rows.map((r) => r.memberId));
  return rows.map((r) => ({ ...r, teams: teamsBy.get(r.memberId) ?? [] }));
}

export async function getMemberProfile(actor: Actor, username: string): Promise<MemberProfile | null> {
  const db = getDb();
  const [row] = await db
    .select({
      ...memberColumns,
      bio: workspaceMembers.bio,
      locale: workspaceMembers.locale,
      workingHours: workspaceMembers.workingHours,
      jobRole: workspaceMembers.jobRole,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.username, username)))
    .limit(1);
  if (!row) return null;
  const [teamsBy, manager] = await Promise.all([
    visibleTeamsFor(actor, [row.memberId]),
    row.managerMemberId
      ? db
          .select({ memberId: workspaceMembers.id, name: user.name, username: user.username })
          .from(workspaceMembers)
          .innerJoin(user, eq(user.id, workspaceMembers.userId))
          .where(
            and(
              eq(workspaceMembers.workspaceId, actor.workspaceId),
              eq(workspaceMembers.id, row.managerMemberId),
              eq(workspaceMembers.status, "active"),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
  ]);
  return { ...row, teams: teamsBy.get(row.memberId) ?? [], manager: manager[0] ?? null };
}

async function getTarget(actor: Actor, memberId: string) {
  const [target] = await getDb()
    .select({ memberId: workspaceMembers.id, role: workspaceMembers.role, status: workspaceMembers.status, userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId)))
    .limit(1);
  if (!target) throw new ServiceError("That person isn't in this workspace.");
  return target;
}

async function activeOwnerCount(workspaceId: string): Promise<number> {
  const [r] = await getDb()
    .select({ n: count() })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, "owner"), eq(workspaceMembers.status, "active")));
  return r.n;
}

async function assertNotLastOwner(workspaceId: string, target: { role: WorkspaceRole; status: string }) {
  if (target.role === "owner" && target.status === "active" && (await activeOwnerCount(workspaceId)) <= 1)
    throw new ServiceError("A workspace needs at least one owner. Make someone else an owner first.");
}

export async function changeMemberRole(actor: Actor, memberId: string, next: WorkspaceRole): Promise<void> {
  assertCan(actor.role, "members.manage");
  const target = await getTarget(actor, memberId);
  if (target.role === next) return;
  if (!canManageMember(actor, target, next)) throw new ForbiddenError();
  if (next !== "owner") await assertNotLastOwner(actor.workspaceId, target);
  await getDb().transaction(async (tx) => {
    await tx
      .update(workspaceMembers)
      .set({ role: next, updatedAt: new Date() })
      .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId)));
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "member.role_changed",
      targetType: "user",
      targetId: target.userId,
      metadata: { from: roleLabels[target.role], to: roleLabels[next] },
    });
  });
  await notify({ workspaceId: actor.workspaceId, recipients: [memberId], type: "role.changed", title: `Your role is now ${roleLabels[next]}`, body: `Previously ${roleLabels[target.role]}.`, path: "/settings/members", actorMemberId: actor.memberId, dedupeKey: `role:${memberId}:${Date.now()}` }).catch(() => 0);
}

export async function setMemberStatus(actor: Actor, memberId: string, status: "active" | "disabled"): Promise<void> {
  assertCan(actor.role, "members.manage");
  const target = await getTarget(actor, memberId);
  if (target.status === status) return;
  if (!canManageMember(actor, target, null)) throw new ForbiddenError();
  if (status === "disabled") await assertNotLastOwner(actor.workspaceId, target);
  await getDb().transaction(async (tx) => {
    await tx
      .update(workspaceMembers)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId)));
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: status === "disabled" ? "member.disabled" : "member.enabled",
      targetType: "user",
      targetId: target.userId,
    });
  });
}

/** Removes someone from the workspace (their account stays). They can rejoin only with a new invite. */
export async function removeMember(actor: Actor, memberId: string): Promise<void> {
  assertCan(actor.role, "members.manage");
  const target = await getTarget(actor, memberId);
  if (!canManageMember(actor, target, null)) throw new ForbiddenError();
  await assertNotLastOwner(actor.workspaceId, target);
  await getDb().transaction(async (tx) => {
    await tx.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId)));
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "member.removed", targetType: "user", targetId: target.userId });
  });
}

/** Leaving is always allowed, except for the last owner. */
export async function leaveWorkspace(actor: Actor): Promise<void> {
  await assertNotLastOwner(actor.workspaceId, { role: actor.role, status: "active" });
  await getDb().transaction(async (tx) => {
    await tx.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)));
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "member.left", targetType: "user", targetId: actor.userId });
  });
}

export type ProfileInput = {
  title: string | null;
  bio: string | null;
  timezone: string | null;
  locale: string | null;
  workingHours: WorkingHours | null;
  managerMemberId: string | null;
};

export async function getMyProfile(actor: Actor) {
  const [row] = await getDb()
    .select({
      title: workspaceMembers.title,
      bio: workspaceMembers.bio,
      timezone: workspaceMembers.timezone,
      locale: workspaceMembers.locale,
      workingHours: workspaceMembers.workingHours,
      managerMemberId: workspaceMembers.managerMemberId,
      avatarKey: workspaceMembers.avatarKey,
      jobRole: workspaceMembers.jobRole,
    })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)))
    .limit(1);
  return row;
}

/** Walks the manager chain to stop A → B → A loops. */
async function managerLoops(workspaceId: string, memberId: string, managerId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: workspaceMembers.id, managerMemberId: workspaceMembers.managerMemberId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, workspaceId));
  const managerOf = new Map(rows.map((r) => [r.id, r.managerMemberId]));
  const seen = new Set<string>();
  for (let cur: string | null = managerId; cur && !seen.has(cur); cur = managerOf.get(cur) ?? null) {
    if (cur === memberId) return true;
    seen.add(cur);
  }
  return false;
}

export async function updateMyProfile(actor: Actor, input: ProfileInput): Promise<void> {
  assertCan(actor.role, "profile.updateOwn");
  if (input.managerMemberId) {
    if (input.managerMemberId === actor.memberId) throw new ServiceError("You can't be your own manager.", "managerMemberId");
    const [m] = await getDb()
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, actor.workspaceId),
          eq(workspaceMembers.id, input.managerMemberId),
          eq(workspaceMembers.status, "active"),
        ),
      )
      .limit(1);
    if (!m) throw new ServiceError("Choose someone from this workspace.", "managerMemberId");
    if (await managerLoops(actor.workspaceId, actor.memberId, input.managerMemberId))
      throw new ServiceError("That person already reports to you.", "managerMemberId");
  }
  await getDb()
    .update(workspaceMembers)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)));
}

/** Sets the actor's avatar key and returns the previous one so the caller can delete the old blob. */
export async function setMyAvatarKey(actor: Actor, key: string | null): Promise<string | null> {
  const db = getDb();
  const [prev] = await db
    .select({ avatarKey: workspaceMembers.avatarKey })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)))
    .limit(1);
  await db
    .update(workspaceMembers)
    .set({ avatarKey: key, updatedAt: new Date() })
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)));
  return prev?.avatarKey ?? null;
}
