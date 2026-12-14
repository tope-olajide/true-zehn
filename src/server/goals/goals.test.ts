import { describe, expect, it } from "vitest";
import { markdownToText, parseInline, parseMarkdown } from "@/lib/markdown";
import { buildGoalTree, canManageGoal, canSeeGoal, canUpdateGoal, capVisibility, evidenceGap, expectedProgress, metricProgress, nextUpdateDate, progressFor, riskSignal, rollup, type GoalAccess, type GoalViewer } from "./rules";

describe("@FR-042 @FR-097 progress and roll-up maths", () => {
  it("metric progress handles increasing and decreasing targets and clamps", () => {
    expect(metricProgress(0, 25, 100)).toBe(25);
    expect(metricProgress(10, 7, 4)).toBe(50); // reduce from 10 days to 4
    expect(metricProgress(0, 150, 100)).toBe(100);
    expect(metricProgress(0, -5, 100)).toBe(0);
    expect(metricProgress(null, 5, 10)).toBe(0);
  });
  it("roll-up averages active children; done counts as 100; archived are ignored", () => {
    expect(rollup([])).toBeNull();
    expect(rollup([{ progress: 20, archived: false, status: "on_track" }, { progress: 60, archived: false, status: "at_risk" }])).toBe(40);
    expect(rollup([{ progress: 30, archived: false, status: "done" }, { progress: 0, archived: false, status: "on_track" }])).toBe(50);
    expect(rollup([{ progress: 90, archived: true, status: "on_track" }, { progress: 10, archived: false, status: "on_track" }])).toBe(10);
  });
  it("progressFor picks the right source per mode", () => {
    const g = { startValue: 0, currentValue: 40, targetValue: 80, progress: 12 };
    expect(progressFor("metric", g, [])).toBe(50);
    expect(progressFor("manual", g, [])).toBe(12);
    expect(progressFor("rollup", g, [])).toBe(12); // no children yet: keeps last value
    expect(progressFor("rollup", g, [{ progress: 70, archived: false, status: "on_track" }])).toBe(70);
  });
});

describe("@FR-045 at-risk rules", () => {
  const base = { status: "on_track" as const, progress: 50, confidence: 7, startDate: "2026-01-01", dueDate: "2026-12-31", nextUpdateDue: null, archived: false };
  it("on pace is ok", () => {
    expect(expectedProgress("2026-01-01", "2026-01-11", "2026-01-06")).toBe(50);
    expect(riskSignal({ ...base, progress: 90 }, "2026-12-01").level).toBe("ok");
  });
  it("behind pace, low confidence, overdue updates and missed due dates", () => {
    expect(riskSignal({ ...base, progress: 25 }, "2026-07-01").level).toBe("at_risk");
    expect(riskSignal({ ...base, progress: 5 }, "2026-07-01").level).toBe("off_track");
    expect(riskSignal({ ...base, progress: 90, confidence: 2 }, "2026-07-01").reasons[0]).toMatch(/Confidence is 2/);
    expect(riskSignal({ ...base, progress: 90, nextUpdateDue: "2026-06-20" }, "2026-07-01").level).toBe("at_risk");
    expect(riskSignal({ ...base, progress: 90, nextUpdateDue: "2026-06-29" }, "2026-07-01").level).toBe("ok");
    expect(riskSignal({ ...base, progress: 90 }, "2027-01-05").level).toBe("off_track");
  });
  it("done and archived goals never flag", () => {
    expect(riskSignal({ ...base, status: "done", progress: 0 }, "2027-06-01").level).toBe("ok");
    expect(riskSignal({ ...base, archived: true, progress: 0 }, "2027-06-01").level).toBe("ok");
  });
});

describe("@FR-084 cadence scheduling", () => {
  it("weekly, biweekly, monthly (capped at month end), none", () => {
    expect(nextUpdateDate("2026-12-13", "weekly")).toBe("2026-12-20");
    expect(nextUpdateDate("2026-12-28", "weekly")).toBe("2027-01-04");
    expect(nextUpdateDate("2026-12-13", "biweekly")).toBe("2026-12-27");
    expect(nextUpdateDate("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(nextUpdateDate("2026-12-15", "monthly")).toBe("2027-01-15");
    expect(nextUpdateDate("2026-12-13", "none")).toBeNull();
  });
});

describe("@FR-044 evidence gap note", () => {
  const d = (s: string) => new Date(s);
  it("flags a 10+ point rise with no linked work in between", () => {
    const ups = [{ progress: 20, publishedAt: d("2026-12-01") }, { progress: 50, publishedAt: d("2026-12-08") }];
    expect(evidenceGap(ups, [])).toMatch(/from 20% to 50%/);
    expect(evidenceGap(ups, [d("2026-12-05")])).toBeNull();
    expect(evidenceGap(ups, [d("2026-11-20")])).toMatch(/no linked work/);
    expect(evidenceGap([{ progress: 20, publishedAt: d("2026-12-01") }, { progress: 25, publishedAt: d("2026-12-08") }], [])).toBeNull();
    expect(evidenceGap([ups[0]], [])).toBeNull();
  });
});

describe("@FR-041 @FR-097 goal permissions and nesting", () => {
  const viewer = (o: Partial<GoalViewer> = {}): GoalViewer => ({ memberId: "me", teamIds: new Set(), isAdmin: false, canWrite: true, leadOf: new Set(), ...o });
  const goal = (o: Partial<GoalAccess> = {}): GoalAccess => ({ ownerMemberId: "owner", createdByMemberId: "creator", teamId: "t1", visibility: "team", stakeholderTeamIds: [], contributorIds: [], ...o });
  it("visibility: private, team, stakeholder team, workspace", () => {
    expect(canSeeGoal(viewer(), goal({ visibility: "private" }))).toBe(false);
    expect(canSeeGoal(viewer({ memberId: "owner" }), goal({ visibility: "private" }))).toBe(true);
    expect(canSeeGoal(viewer({ isAdmin: true }), goal({ visibility: "private" }))).toBe(false); // admins don't read private goals
    expect(canSeeGoal(viewer(), goal())).toBe(false);
    expect(canSeeGoal(viewer({ teamIds: new Set(["t1"]) }), goal())).toBe(true);
    expect(canSeeGoal(viewer({ teamIds: new Set(["t2"]) }), goal({ stakeholderTeamIds: ["t2"] }))).toBe(true);
    expect(canSeeGoal(viewer(), goal({ visibility: "workspace" }))).toBe(true);
  });
  it("managing: owner, creator, team lead, admin; read-only never", () => {
    expect(canManageGoal(viewer({ memberId: "owner" }), goal())).toBe(true);
    expect(canManageGoal(viewer({ memberId: "creator" }), goal())).toBe(true);
    expect(canManageGoal(viewer({ leadOf: new Set(["t1"]) }), goal())).toBe(true);
    expect(canManageGoal(viewer({ isAdmin: true }), goal())).toBe(true);
    expect(canManageGoal(viewer({ teamIds: new Set(["t1"]) }), goal())).toBe(false);
    expect(canManageGoal(viewer({ memberId: "owner", canWrite: false }), goal())).toBe(false);
  });
  it("contributors can post updates but not manage", () => {
    const g = goal({ contributorIds: ["me"] });
    expect(canUpdateGoal(viewer(), g)).toBe(true);
    expect(canManageGoal(viewer(), g)).toBe(false);
    expect(canUpdateGoal(viewer({ canWrite: false }), g)).toBe(false);
  });
  it("children are never more visible than parents", () => {
    expect(capVisibility("workspace", "team")).toBe("team");
    expect(capVisibility("team", "private")).toBe("private");
    expect(capVisibility("private", "workspace")).toBe("private");
  });
  it("tree is depth-first with orphans as roots", () => {
    const rows = [
      { id: "a", parentId: null, title: "B obj" },
      { id: "b", parentId: "a", title: "KR 2" },
      { id: "c", parentId: "a", title: "KR 1" },
      { id: "d", parentId: "hidden", title: "A orphan" },
    ];
    expect(buildGoalTree(rows).map((r) => `${r.level}:${r.id}`)).toEqual(["0:d", "0:a", "1:c", "1:b"]);
  });
});

describe("@FR-097 safe Markdown for updates", () => {
  it("parses the supported subset", () => {
    const b = parseMarkdown("## Shipped\n\n**Invites** are *live*.\n- one\n- two\n\n1. first\n> quote\n```\ncode\n```");
    expect(b.map((x) => x.t)).toEqual(["h", "p", "ul", "ol", "quote", "pre"]);
    expect(parseInline("see https://example.com/a.")[1]).toEqual({ t: "a", href: "https://example.com/a", c: [{ t: "text", v: "https://example.com/a" }] });
  });
  it("drops unsafe links and foreign images", () => {
    expect(parseInline("[x](javascript:alert(1))")).toEqual([{ t: "text", v: "x" }, { t: "text", v: ")" }]);
    expect(parseInline("![cat](https://evil.test/c.png)")).toEqual([{ t: "text", v: "cat" }]);
    expect(parseInline("![cat](/api/goal-images/123e4567-e89b-12d3-a456-426614174000)")[0]).toMatchObject({ t: "img" });
    expect(parseInline("<script>alert(1)</script>")).toEqual([{ t: "text", v: "<script>alert(1)</script>" }]);
  });
  it("plain text for notifications", () => {
    expect(markdownToText("**Done**: [docs](https://x.test)\n- a")).toBe("Done: docs\n- a");
  });
});
