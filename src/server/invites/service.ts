import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { invites, teamMembers, teams, user, workspaceMembers, workspaces, type WorkspaceRole } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { assertCan, can, ForbiddenError, invitableRoles, inviteStatus, type InviteStatus } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import { hashToken, looksLikeToken, newToken } from "@/server/security/tokens";
import type { Actor } from "@/server/workspaces/service";
import { listTeams } from "@/server/teams/service";

export const INVITE_EXPIRY_DAYS = [1, 7, 30] as const;
export const INVITE_MAX_USES = [1, 5, 25] as const;

export type InviteInput = { role: WorkspaceRole; teamId: string | null; expiresInDays: number; maxUses: number; note: string | null };

export type InviteRow = {
  id: string;
  role: WorkspaceRole;
  teamName: string | null;
  note: string | null;
  uses: number;
  maxUses: number;
  expiresAt: Date;
  createdAt: Date;
  createdByName: string | null;
  createdByMe: boolean;
  status: InviteStatus;
};

/** Creates an invite link. The raw token is returned once; only its hash is stored (FR-005). */
export async function createInvite(actor: Actor, input: InviteInput): Promise<{ token: string }> {
  assertCan(actor.role, "invites.create");
  if (!invitableRoles(actor.role).includes(input.role)) throw new ServiceError("You can't invite people with that role.", "role");
  if (!(INVITE_EXPIRY_DAYS as readonly number[]).includes(input.expiresInDays)) throw new ServiceError("Choose an expiry.", "expiresInDays");
  if (!(INVITE_MAX_USES as readonly number[]).includes(input.maxUses)) throw new ServiceError("Choose how many people can use it.", "maxUses");
  if (input.teamId) {
    const team = (await listTeams(actor)).find((t) => t.id === input.teamId);
    // Inviting into a team requires managing it (or the team being open).
    if (!team || (!team.canManage && team.visibility !== "open")) throw new ServiceError("Choose a team you manage.", "teamId");
  }
  const token = newToken();
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(invites)
      .values({
        workspaceId: actor.workspaceId,
        tokenHash: hashToken(token),
        role: input.role,
        teamId: input.teamId,
        note: input.note,
        maxUses: input.maxUses,
        expiresAt: new Date(Date.now() + input.expiresInDays * 86_400_000),
        createdBy: actor.userId,
      })
      .returning({ id: invites.id });
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "invite.created",
      targetType: "invite",
      targetId: row.id,
      metadata: { role: input.role, teamId: input.teamId, maxUses: input.maxUses, expiresInDays: input.expiresInDays },
    });
  });
  return { token };
}

/** Admins see every invite; team leads see the ones they created. */
export async function listInvites(actor: Actor): Promise<InviteRow[]> {
  assertCan(actor.role, "invites.create");
  const all = can(actor.role, "invites.manage");
  const rows = await getDb()
    .select({
      id: invites.id,
      role: invites.role,
      teamName: teams.name,
      note: invites.note,
      uses: invites.uses,
      maxUses: invites.maxUses,
      expiresAt: invites.expiresAt,
      revokedAt: invites.revokedAt,
      createdAt: invites.createdAt,
      createdBy: invites.createdBy,
      createdByName: user.name,
    })
    .from(invites)
    .leftJoin(teams, eq(teams.id, invites.teamId))
    .leftJoin(user, eq(user.id, invites.createdBy))
    .where(and(eq(invites.workspaceId, actor.workspaceId), all ? undefined : eq(invites.createdBy, actor.userId)))
    .orderBy(desc(invites.createdAt))
    .limit(100);
  const now = new Date();
  return rows.map(({ revokedAt, createdBy, ...r }) => ({
    ...r,
    createdByMe: createdBy === actor.userId,
    status: inviteStatus({ ...r, revokedAt }, now),
  }));
}

export async function revokeInvite(actor: Actor, inviteId: string): Promise<void> {
  assertCan(actor.role, "invites.create");
  const db = getDb();
  const [inv] = await db
    .select({ id: invites.id, createdBy: invites.createdBy })
    .from(invites)
    .where(and(eq(invites.workspaceId, actor.workspaceId), eq(invites.id, inviteId)))
    .limit(1);
  if (!inv) throw new ServiceError("That invite doesn't exist.");
  if (!can(actor.role, "invites.manage") && inv.createdBy !== actor.userId) throw new ForbiddenError();
  await db.transaction(async (tx) => {
    await tx.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.id, inviteId), eq(invites.workspaceId, actor.workspaceId)));
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "invite.revoked", targetType: "invite", targetId: inviteId });
  });
}

export type InvitePreview =
  | { state: "invalid" }
  | {
      state: InviteStatus;
      workspaceName: string;
      workspaceSlug: string;
      role: WorkspaceRole;
      teamName: string | null;
      invitedBy: string | null;
      expiresAt: Date;
    };

/** What the join page shows for a token. Unknown and malformed tokens look the same. */
export async function previewInvite(token: string): Promise<InvitePreview> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const [row] = await getDb()
    .select({
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
      role: invites.role,
      teamName: teams.name,
      teamVisibility: teams.visibility,
      invitedBy: user.name,
      expiresAt: invites.expiresAt,
      revokedAt: invites.revokedAt,
      uses: invites.uses,
      maxUses: invites.maxUses,
    })
    .from(invites)
    .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
    .leftJoin(teams, eq(teams.id, invites.teamId))
    .leftJoin(user, eq(user.id, invites.createdBy))
    .where(eq(invites.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return { state: "invalid" };
  return {
    state: inviteStatus(row, new Date()),
    workspaceName: row.workspaceName,
    workspaceSlug: row.workspaceSlug,
    role: row.role,
    teamName: row.teamName,
    invitedBy: row.invitedBy,
    expiresAt: row.expiresAt,
  };
}

export type AcceptResult = { slug: string; alreadyMember: boolean };

/**
 * Accepts an invite in one transaction. The invite row is locked so two people can't both take the
 * last use. Existing members are sent to the workspace without using the invite; people an admin
 * disabled stay disabled.
 */
export async function acceptInvite(token: string, userId: string): Promise<AcceptResult> {
  if (!looksLikeToken(token)) throw new ServiceError("This invite link isn't valid.");
  return getDb().transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, hashToken(token)))
      .for("update")
      .limit(1);
    if (!inv) throw new ServiceError("This invite link isn't valid.");
    const [ws] = await tx.select({ slug: workspaces.slug }).from(workspaces).where(eq(workspaces.id, inv.workspaceId)).limit(1);
    const [existing] = await tx
      .select({ id: workspaceMembers.id, status: workspaceMembers.status })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, inv.workspaceId), eq(workspaceMembers.userId, userId)))
      .limit(1);
    if (existing?.status === "disabled") throw new ServiceError("Your access to this workspace was turned off. Ask an admin.");
    if (existing) return { slug: ws.slug, alreadyMember: true };

    const status = inviteStatus(inv, new Date());
    if (status === "expired") throw new ServiceError("This invite link has expired. Ask for a new one.");
    if (status === "revoked") throw new ServiceError("This invite link was turned off. Ask for a new one.");
    if (status === "used") throw new ServiceError("This invite link has already been used. Ask for a new one.");

    const [member] = await tx
      .insert(workspaceMembers)
      .values({ workspaceId: inv.workspaceId, userId, role: inv.role })
      .returning({ id: workspaceMembers.id });
    if (inv.teamId) {
      await tx.insert(teamMembers).values({ workspaceId: inv.workspaceId, teamId: inv.teamId, memberId: member.id, role: "member" }).onConflictDoNothing();
    }
    await tx.update(invites).set({ uses: sql`${invites.uses} + 1` }).where(eq(invites.id, inv.id));
    await audit(tx, {
      workspaceId: inv.workspaceId,
      actorId: userId,
      action: "member.joined",
      targetType: "invite",
      targetId: inv.id,
      metadata: { role: inv.role, teamId: inv.teamId },
    });
    return { slug: ws.slug, alreadyMember: false };
  });
}
