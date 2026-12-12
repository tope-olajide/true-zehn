import { describe, expect, it } from "vitest";
import { workspaceRoles, type WorkspaceRole } from "@/server/db/schema/workspace";
import {
  assertCan,
  can,
  canManageMember,
  canManageTeam,
  canSeeTeam,
  ForbiddenError,
  invitableRoles,
  inviteStatus,
  workspaceActions,
  type WorkspaceAction,
} from "./policy";

// Expected matrix, written out by hand so a change to the policy has to change this table too.
// Columns: owner, admin, team_lead, member, read_only.
const Y = true;
const N = false;
const matrix: Record<WorkspaceAction, [boolean, boolean, boolean, boolean, boolean]> = {
  "workspace.view": [Y, Y, Y, Y, Y],
  "workspace.update": [Y, Y, N, N, N],
  "members.view": [Y, Y, Y, Y, Y],
  "members.manage": [Y, Y, N, N, N],
  "invites.create": [Y, Y, Y, N, N],
  "invites.manage": [Y, Y, N, N, N],
  "teams.create": [Y, Y, Y, N, N],
  "teams.join": [Y, Y, Y, Y, N],
  "teams.viewAllPrivate": [Y, Y, N, N, N],
  "teams.manageAny": [Y, Y, N, N, N],
  "audit.view": [Y, Y, N, N, N],
  "content.write": [Y, Y, Y, Y, N],
  "profile.updateOwn": [Y, Y, Y, Y, Y],
};
const order: WorkspaceRole[] = ["owner", "admin", "team_lead", "member", "read_only"];

describe("role-by-action matrix", () => {
  it("covers every action and role", () => {
    expect(Object.keys(matrix).sort()).toEqual([...workspaceActions].sort());
    expect([...order].sort()).toEqual([...workspaceRoles].sort());
  });

  for (const action of workspaceActions) {
    order.forEach((role, i) => {
      const expected = matrix[action][i];
      it(`${role} ${expected ? "can" : "cannot"} ${action}`, () => {
        expect(can(role, action)).toBe(expected);
        if (expected) expect(() => assertCan(role, action)).not.toThrow();
        else expect(() => assertCan(role, action)).toThrow(ForbiddenError);
      });
    });
  }
});

describe("member management", () => {
  const m = (role: WorkspaceRole, memberId: string = role) => ({ role, memberId });

  it("nobody changes their own role", () => {
    expect(canManageMember(m("owner", "a"), m("owner", "a"), "member")).toBe(false);
  });
  it("owners manage everyone, including other owners", () => {
    expect(canManageMember(m("owner", "a"), m("owner", "b"), "admin")).toBe(true);
    expect(canManageMember(m("owner"), m("member"), "owner")).toBe(true);
  });
  it("admins manage people below admin and can't grant admin or owner", () => {
    expect(canManageMember(m("admin"), m("member"), "team_lead")).toBe(true);
    expect(canManageMember(m("admin"), m("member"), null)).toBe(true);
    expect(canManageMember(m("admin"), m("member"), "admin")).toBe(false);
    expect(canManageMember(m("admin"), m("member"), "owner")).toBe(false);
    expect(canManageMember(m("admin", "a"), m("admin", "b"), "member")).toBe(false);
    expect(canManageMember(m("admin"), m("owner"), null)).toBe(false);
  });
  it("team leads, members and read-only people manage nobody", () => {
    for (const r of ["team_lead", "member", "read_only"] as const) {
      expect(canManageMember(m(r), m("read_only"), "member")).toBe(false);
    }
  });
});

describe("invites", () => {
  it("limits the roles each inviter can grant", () => {
    expect(invitableRoles("owner")).toEqual(["admin", "team_lead", "member", "read_only"]);
    expect(invitableRoles("admin")).toEqual(["team_lead", "member", "read_only"]);
    expect(invitableRoles("team_lead")).toEqual(["member", "read_only"]);
    expect(invitableRoles("member")).toEqual([]);
    expect(invitableRoles("read_only")).toEqual([]);
    for (const r of workspaceRoles) expect(invitableRoles(r)).not.toContain("owner");
  });

  const now = new Date("2026-12-11T12:00:00Z");
  const base = { expiresAt: new Date("2026-12-12T12:00:00Z"), revokedAt: null, uses: 0, maxUses: 1 };
  it("reports status", () => {
    expect(inviteStatus(base, now)).toBe("active");
    expect(inviteStatus({ ...base, expiresAt: now }, now)).toBe("expired");
    expect(inviteStatus({ ...base, uses: 1 }, now)).toBe("used");
    expect(inviteStatus({ ...base, revokedAt: now }, now)).toBe("revoked");
  });
});

describe("teams", () => {
  it("private teams are hidden from non-members below admin", () => {
    expect(canSeeTeam("member", "private", false)).toBe(false);
    expect(canSeeTeam("team_lead", "private", false)).toBe(false);
    expect(canSeeTeam("read_only", "private", false)).toBe(false);
    expect(canSeeTeam("member", "private", true)).toBe(true);
    expect(canSeeTeam("admin", "private", false)).toBe(true);
    expect(canSeeTeam("read_only", "open", false)).toBe(true);
  });
  it("leads manage their own team; admins manage any", () => {
    expect(canManageTeam("member", "lead")).toBe(true);
    expect(canManageTeam("team_lead", "member")).toBe(false);
    expect(canManageTeam("team_lead", null)).toBe(false);
    expect(canManageTeam("admin", null)).toBe(true);
    expect(canManageTeam("read_only", "lead")).toBe(false);
  });
});
