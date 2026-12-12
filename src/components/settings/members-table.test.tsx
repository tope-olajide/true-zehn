// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const manageMemberAction = vi.fn(async () => ({ ok: true }));
vi.mock("@/server/members/actions", () => ({ manageMemberAction: (...a: unknown[]) => manageMemberAction(...(a as [])) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MembersTable, type MemberTableRow } from "./members-table";

const rows: MemberTableRow[] = [
  { memberId: "m-owner", name: "Ada Owner", username: "ada", title: null, avatarKey: null, role: "owner", status: "active", memberType: "human", joinedAt: new Date("2026-12-01T00:00:00Z"), teams: [] },
  { memberId: "m-bea", name: "Bea Member", username: "bea", title: null, avatarKey: null, role: "member", status: "active", memberType: "human", joinedAt: new Date("2026-12-02T00:00:00Z"), teams: [] },
];

describe("MembersTable", () => {
  it("submits a role change and settles (not stuck pending)", async () => {
    render(<MembersTable slug="ws" rows={rows} actor={{ role: "owner", memberId: "m-owner" }} canManage dates={{ format: "medium", timeZone: "UTC" }} />);
    const select = screen.getByLabelText("Role for Bea Member") as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(select, { target: { value: "read_only" } });
    });
    await waitFor(() => expect(manageMemberAction).toHaveBeenCalledTimes(1));
    const fd = (manageMemberAction.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(fd.get("memberId")).toBe("m-bea");
    expect(fd.get("op")).toBe("role");
    expect(fd.get("role")).toBe("read_only");
    await waitFor(() => expect((screen.getByLabelText("Role for Bea Member") as HTMLSelectElement).disabled).toBe(false), { timeout: 3000 });
  });

  it("offers no role control for the actor's own row", () => {
    render(<MembersTable slug="ws" rows={rows} actor={{ role: "owner", memberId: "m-owner" }} canManage dates={{ format: "medium", timeZone: "UTC" }} />);
    expect(screen.queryByLabelText("Role for Ada Owner")).toBeNull();
  });
});
