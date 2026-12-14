import { describe, expect, it } from "vitest";
import { nextRun } from "../schedules/rules";
import { answerDiff, canSeeQuestion, describeSchedule, diffSummary, groupByView, oneOnOneSlot, PRESETS } from "./rules";

describe("@FR-098 schedule kinds", () => {
  it("before my 1:1: meeting time minus the lead, on the slot grid, wrapping to the day before", () => {
    expect(oneOnOneSlot({ weekday: 2, time: "10:00", leadMinutes: 60 })).toEqual({ time: "09:00", days: [2] });
    expect(oneOnOneSlot({ weekday: 2, time: "10:10", leadMinutes: 30 })).toEqual({ time: "09:30", days: [2] }); // 09:40 rounds down, never late
    expect(oneOnOneSlot({ weekday: 1, time: "00:30", leadMinutes: 60 })).toEqual({ time: "23:30", days: [0] });
    expect(oneOnOneSlot({ weekday: 0, time: "09:00", leadMinutes: 1440 })).toEqual({ time: "09:00", days: [6] });
  });
  it("the slot feeds the DST-safe scheduler (Lagos has no DST; London shifts)", () => {
    const slot = oneOnOneSlot({ weekday: 3, time: "10:00", leadMinutes: 120 }); // Wed 08:00
    const next = nextRun({ ...slot, timeZone: "Africa/Lagos" }, new Date("2026-12-14T12:00:00Z"));
    expect(next?.toISOString()).toBe("2026-12-16T07:00:00.000Z");
    const london = nextRun({ time: "09:00", days: [1], timeZone: "Europe/London" }, new Date("2026-03-27T00:00:00Z"));
    expect(london?.toISOString()).toBe("2026-03-30T08:00:00.000Z"); // BST after 29 March
  });
  it("describes schedules in plain words", () => {
    expect(describeSchedule({ kind: "schedule", time: "08:45", days: [1, 2, 3, 4, 5], oneOnOne: null })).toBe("Weekdays at 08:45");
    expect(describeSchedule({ kind: "schedule", time: "16:00", days: [5], oneOnOne: null })).toBe("Fri at 16:00");
    expect(describeSchedule({ kind: "before_1on1", time: "", days: [], oneOnOne: { weekday: 2, time: "10:00", leadMinutes: 60 } })).toBe("1 h before my 1:1 (Tue 10:00)");
  });
  it("presets are complete", () => {
    for (const p of PRESETS) {
      expect(p.question.length).toBeGreaterThan(8);
      if (p.kind === "schedule") expect(p.days.length).toBeGreaterThan(0);
    }
  });
});

describe("@FR-098 answer diff", () => {
  it("first answer, additions, removals, nothing new", () => {
    expect(answerDiff(null, ["activity:a"])).toEqual({ first: true, added: [], removed: 0 });
    expect(answerDiff(["activity:a", "goal:g"], ["activity:a", "memory:m", "checkin:c"])).toEqual({ first: false, added: ["memory:m", "checkin:c"], removed: 1 });
    expect(answerDiff(["activity:a"], ["activity:a"])).toEqual({ first: false, added: [], removed: 0 });
    expect(diffSummary({ first: false, added: ["x", "y"], removed: 1 })).toBe("2 new records, 1 no longer relevant since the last answer.");
    expect(diffSummary({ first: false, added: [], removed: 0 })).toBe("Nothing new since the last answer.");
  });
});

describe("@FR-098 subscriber permissions at delivery", () => {
  it("question visibility", () => {
    const v = { memberId: "me", teamIds: new Set(["t1"]) };
    expect(canSeeQuestion(v, { ownerMemberId: "x", visibility: "private", teamId: "t1" })).toBe(false);
    expect(canSeeQuestion(v, { ownerMemberId: "x", visibility: "team", teamId: "t1" })).toBe(true);
    expect(canSeeQuestion({ ...v, teamIds: new Set() }, { ownerMemberId: "x", visibility: "team", teamId: "t1" })).toBe(false); // left the team
    expect(canSeeQuestion(v, { ownerMemberId: "x", visibility: "workspace", teamId: null })).toBe(true);
  });
  it("subscribers share an AI call only when they see exactly the same sources", () => {
    const groups = groupByView([
      { who: "a", keys: ["activity:1", "goal:2"] },
      { who: "b", keys: ["goal:2", "activity:1"] },
      { who: "c", keys: ["activity:1"] }, // can't see the goal: gets its own answer
    ]);
    expect(groups.map((g) => g.map((x) => x.who))).toEqual([["a", "b"], ["c"]]);
  });
});
