import type { WorkspaceRole } from "@/server/db/schema/workspace";

/**
 * Role-based access control for a workspace (FR-006). Pure and framework-free so the full
 * role-by-action matrix is unit-tested. Services call these checks; the UI only uses them to
 * hide controls a person can't use. Enforcement is always on the server.
 */
export const roleRank: Record<WorkspaceRole, number> = { read_only: 0, member: 1, team_lead: 2, admin: 3, owner: 4 };

export const roleLabels: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  team_lead: "Team lead",
  member: "Member",
  read_only: "Read-only",
};

export const roleDescriptions: Record<WorkspaceRole, string> = {
  owner: "Everything, including making other owners.",
  admin: "Manage settings, members, teams and invites.",
  team_lead: "Create teams, manage the teams they lead, invite members.",
  member: "Use every module, join open teams.",
  read_only: "View shared work. Can't post or change anything.",
};

export type WorkspaceAction =
  | "workspace.view"
  | "workspace.update"
  | "members.view"
  | "members.manage"
  | "invites.create"
  | "invites.manage"
  | "teams.create"
  | "teams.join"
  | "teams.viewAllPrivate"
  | "teams.manageAny"
  | "audit.view"
  | "content.write"
  | "profile.updateOwn";

/** Minimum role for each action. Team-specific rights (leading a team) are handled by canManageTeam. */
const minimumRole: Record<WorkspaceAction, WorkspaceRole> = {
  "workspace.view": "read_only",
  "workspace.update": "admin",
  "members.view": "read_only",
  "members.manage": "admin",
  "invites.create": "team_lead",
  "invites.manage": "admin",
  "teams.create": "team_lead",
  "teams.join": "member",
  "teams.viewAllPrivate": "admin",
  "teams.manageAny": "admin",
  "audit.view": "admin",
  "content.write": "member",
  "profile.updateOwn": "read_only",
};

export const workspaceActions = Object.keys(minimumRole) as WorkspaceAction[];

export function can(role: WorkspaceRole, action: WorkspaceAction): boolean {
  return roleRank[role] >= roleRank[minimumRole[action]];
}

export class ForbiddenError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function assertCan(role: WorkspaceRole, action: WorkspaceAction): void {
  if (!can(role, action)) throw new ForbiddenError();
}

/** Roles an inviter may hand out through an invite link. Nobody invites an owner. */
export function invitableRoles(inviter: WorkspaceRole): WorkspaceRole[] {
  if (inviter === "owner") return ["admin", "team_lead", "member", "read_only"];
  if (inviter === "admin") return ["team_lead", "member", "read_only"];
  if (inviter === "team_lead") return ["member", "read_only"];
  return [];
}

/**
 * Whether `actor` may change `target`'s role to `next` (or disable/remove them when `next` is null).
 * Owners manage everyone, including other owners. Admins manage people below admin and can't grant
 * admin or owner. Nobody changes their own role (prevents accidental lockout); the last-owner rule
 * is checked against the database by the service.
 */
export function canManageMember(
  actor: { role: WorkspaceRole; memberId: string },
  target: { role: WorkspaceRole; memberId: string },
  next: WorkspaceRole | null,
): boolean {
  if (actor.memberId === target.memberId) return false;
  if (actor.role === "owner") return true;
  if (actor.role !== "admin") return false;
  if (roleRank[target.role] >= roleRank.admin) return false;
  return next === null || roleRank[next] < roleRank.admin;
}

/** Leads of a team manage it; admins and owners manage every team. */
export function canManageTeam(role: WorkspaceRole, teamRole: "lead" | "member" | null): boolean {
  return can(role, "teams.manageAny") || (teamRole === "lead" && role !== "read_only");
}

/** Private teams are visible to their members and to admins; open teams to everyone in the workspace. */
export function canSeeTeam(role: WorkspaceRole, visibility: "open" | "private", isTeamMember: boolean): boolean {
  return visibility === "open" || isTeamMember || can(role, "teams.viewAllPrivate");
}

/** Invite state from stored fields (FR-005). */
export type InviteStatus = "active" | "expired" | "revoked" | "used";

export function inviteStatus(
  invite: { expiresAt: Date; revokedAt: Date | null; uses: number; maxUses: number },
  now: Date,
): InviteStatus {
  if (invite.revokedAt) return "revoked";
  if (invite.uses >= invite.maxUses) return "used";
  if (invite.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}
