import { describe, expect, it } from "vitest";
import { canSeeCheckin, carriedTexts, dayState, forViewer, isEditable, parsePlanLines, routeBlockers, skipReason, type CheckinRecord } from "./rules";

const c: CheckinRecord = {
  id: "c1",
  memberId: "m-ada",
  teamId: "t-web",
  checkinDate: "2026-12-14",
  status: "submitted",
  snoozedUntil: null,
  progress: "Shipped onboarding",
  plan: "- Fix login\n- Write docs",
  blockers: [{ text: "Need API keys", waitingOnMemberId: "m-bea" }],
  learning: null,
  reflection: "Feeling stretched",
  energy: 2,
  visibility: "team",
  submittedAt: new Date("2026-12-14T09:00:00Z"),
};

describe("@FR-021 private reflection and energy", () => {
  it("only the author sees them; everyone else (leads and admins included) gets them stripped", () => {
    expect(forViewer(c, "m-ada")).toMatchObject({ reflection: "Feeling stretched", energy: 2 });
    const other = forViewer(c, "m-lead");
    expect("reflection" in other).toBe(false);
    expect("energy" in other).toBe(false);
    expect(JSON.stringify(other)).not.toContain("stretched");
  });
});

describe("@FR-017 visibility and editing", () => {
  const viewer = { memberId: "m-bea", teamIds: new Set(["t-web"]) };
  it("team check-ins are visible to the team, workspace check-ins to everyone", () => {
    expect(canSeeCheckin(viewer, c)).toBe(true);
    expect(canSeeCheckin({ memberId: "m-cy", teamIds: new Set(["t-api"]) }, c)).toBe(false);
    expect(canSeeCheckin({ memberId: "m-cy", teamIds: new Set() }, { ...c, visibility: "workspace" })).toBe(true);
    expect(canSeeCheckin({ memberId: "m-cy", teamIds: new Set() }, { ...c, teamId: null })).toBe(false);
  });
  it("is editable until the end of the author's day", () => {
    expect(isEditable(c, "2026-12-14")).toBe(true);
    expect(isEditable(c, "2026-12-15")).toBe(false);
  });
});

describe("@FR-018 @FR-096 plans and blockers", () => {
  it("splits plans into items", () => {
    expect(parsePlanLines("- Fix login\n* Write docs\n1. Review PR\n\n  ")).toEqual(["Fix login", "Write docs", "Review PR"]);
    expect(parsePlanLines(null)).toEqual([]);
    expect(parsePlanLines(Array.from({ length: 12 }, (_, i) => `item ${i}`).join("\n"))).toHaveLength(10);
  });
  it("routes blockers with stable keys to the person they wait on", () => {
    const r = routeBlockers("c1", [{ text: "Need API keys", waitingOnMemberId: "m-bea" }, { text: "  ", waitingOnMemberId: null }, { text: "x".repeat(130), waitingOnMemberId: null }]);
    expect(r).toEqual([
      { key: "checkin:c1:blocker:0", title: "Need API keys", body: null, assigneeMemberId: "m-bea" },
      { key: "checkin:c1:blocker:1", title: `${"x".repeat(117)}…`, body: "x".repeat(130), assigneeMemberId: null },
    ]);
  });
  it("carries over only the items marked carried", () => {
    expect(carriedTexts([{ id: "p1", text: "A" }, { id: "p2", text: "B" }, { id: "p3", text: "C" }], [{ id: "p1", state: "done" }, { id: "p2", state: "carried" }, { id: "p3", state: "dropped" }])).toEqual([{ fromId: "p2", text: "B" }]);
  });
});

describe("@FR-022 @FR-082 @FR-096 schedules, holidays, leave, states (reminders only for non-submitters)", () => {
  const ctx = { teamDays: [1, 2, 3, 4, 5], holidays: new Set(["2026-12-25"]), leave: [{ startsOn: "2026-12-28", endsOn: "2026-12-31" }] };
  const now = new Date("2026-12-14T11:00:00Z");
  it("knows when nobody is expected", () => {
    expect(skipReason("2026-12-14", ctx)).toBeNull(); // Monday
    expect(skipReason("2026-12-13", ctx)).toBe("not_scheduled"); // Sunday
    expect(skipReason("2026-12-25", ctx)).toBe("holiday");
    expect(skipReason("2026-12-29", ctx)).toBe("on_leave");
  });
  it("derives the day state", () => {
    expect(dayState(null, "2026-12-14", ctx, "09:00", "10:00", now)).toBe("due");
    expect(dayState(null, "2026-12-14", ctx, "10:30", "10:00", now)).toBe("late");
    expect(dayState({ status: "snoozed", snoozedUntil: new Date("2026-12-14T12:00:00Z") }, "2026-12-14", ctx, "10:30", "10:00", now)).toBe("snoozed");
    expect(dayState({ status: "snoozed", snoozedUntil: new Date("2026-12-14T10:00:00Z") }, "2026-12-14", ctx, "10:30", "10:00", now)).toBe("late");
    expect(dayState({ status: "not_working", snoozedUntil: null }, "2026-12-14", ctx, "10:30", "10:00", now)).toBe("not_working");
    expect(dayState(null, "2026-12-29", ctx, "10:30", "10:00", now)).toBe("on_leave");
    expect(dayState({ status: "submitted", snoozedUntil: null }, "2026-12-13", ctx, "10:30", "10:00", now)).toBe("submitted");
  });
});
