import { describe, expect, it } from "vitest";
import { captureSchema } from "@/server/activity/schema";
import { awayStart, buildBrief, buildTeamBrief, canSeeActivity, movedWindowStart, type BriefActivity, type Viewer } from "./rules";

const me = "m-me";
const viewer: Viewer = { memberId: me, teamIds: new Set(["t-web"]) };
const now = new Date("2026-12-14T09:00:00Z"); // Monday
let n = 0;
const act = (over: Partial<BriefActivity>): BriefActivity => ({
  id: `a${++n}`,
  kind: "progress",
  title: `Item ${n}`,
  actorMemberId: "m-bea",
  actorName: "Bea",
  teamId: "t-web",
  teamName: "Web",
  projectName: null,
  visibility: "team",
  assigneeMemberId: null,
  dueOn: null,
  resolvedAt: null,
  occurredAt: new Date("2026-12-14T08:00:00Z"),
  source: "manual",
  ...over,
});
const brief = (activities: BriefActivity[], states = new Map<string, "reviewed" | "dismissed">()) =>
  buildBrief({ now, viewer, windowStart: new Date("2026-12-11T00:00:00Z"), activities, states, myTeams: [{ id: "t-web", name: "Web" }] });

describe("@FR-009 visibility", () => {
  it("private items are visible only to their author", () => {
    expect(canSeeActivity(viewer, { actorMemberId: "m-bea", visibility: "private", teamId: "t-web" })).toBe(false);
    expect(canSeeActivity(viewer, { actorMemberId: me, visibility: "private", teamId: null })).toBe(true);
  });
  it("team items are visible to team members only", () => {
    expect(canSeeActivity(viewer, { actorMemberId: "m-bea", visibility: "team", teamId: "t-web" })).toBe(true);
    expect(canSeeActivity(viewer, { actorMemberId: "m-bea", visibility: "team", teamId: "t-api" })).toBe(false);
    expect(canSeeActivity(viewer, { actorMemberId: "m-bea", visibility: "team", teamId: null })).toBe(false);
  });
  it("workspace items are visible to everyone", () => {
    expect(canSeeActivity(viewer, { actorMemberId: "m-bea", visibility: "workspace", teamId: "t-api" })).toBe(true);
  });
  it("the brief never includes items the viewer can't see", () => {
    const b = brief([act({ visibility: "private", title: "secret" }), act({ teamId: "t-api", teamName: "API", title: "other team" })]);
    const titles = [...b.moved, ...b.attention, ...b.next, ...b.actions].map((i) => i.activity.title);
    expect(titles).not.toContain("secret");
    expect(titles).not.toContain("other team");
    expect(b.pulse[0].activePeople).toBe(0);
  });
});

describe("@FR-009 @FR-094 ranking", () => {
  it("blockers waiting on me outrank team blockers, which outrank my own", () => {
    const b = brief([
      act({ kind: "blocker", title: "team blocker" }),
      act({ kind: "blocker", title: "mine", actorMemberId: me }),
      act({ kind: "blocker", title: "waits on me", assigneeMemberId: me }),
      act({ kind: "blocker", title: "resolved", assigneeMemberId: me, resolvedAt: now }),
    ]);
    expect(b.attention.map((i) => i.activity.title)).toEqual(["waits on me", "team blocker", "mine"]);
    expect(b.attention[0].reason).toBe("Bea is waiting on you.");
    expect(b.headline).toBe("1 person is waiting on you.");
  });

  it("what moved: shipped > decision > progress; teammates above others; window respected", () => {
    const b = brief([
      act({ kind: "progress", title: "progress" }),
      act({ kind: "shipped", title: "shipped other team", visibility: "workspace", teamId: "t-api", teamName: "API" }),
      act({ kind: "shipped", title: "shipped team" }),
      act({ kind: "decision", title: "decision" }),
      act({ kind: "shipped", title: "too old", occurredAt: new Date("2026-12-10T12:00:00Z") }),
    ]);
    expect(b.moved.map((i) => i.activity.title)).toEqual(["shipped team", "decision", "shipped other team", "progress"]);
    expect(b.moved[0].reason).toContain("Shipped by Bea in Web");
  });

  it("dismissed items disappear; reviewed items sink to the bottom", () => {
    const a1 = act({ kind: "shipped", title: "reviewed one" });
    const a2 = act({ kind: "progress", title: "plain" });
    const a3 = act({ kind: "shipped", title: "dismissed" });
    const b = brief([a1, a2, a3], new Map([[a1.id, "reviewed"], [a3.id, "dismissed"]] as const));
    expect(b.moved.map((i) => i.activity.title)).toEqual(["plain", "reviewed one"]);
    expect(b.moved[1].reviewed).toBe(true);
  });

  it("action items: mine or assigned to me, overdue first, resolved hidden", () => {
    const b = brief([
      act({ kind: "action", title: "later", assigneeMemberId: me, dueOn: "2026-12-20" }),
      act({ kind: "action", title: "overdue", assigneeMemberId: me, dueOn: "2026-12-10" }),
      act({ kind: "action", title: "my own", actorMemberId: me }),
      act({ kind: "action", title: "someone else's", assigneeMemberId: "m-cy" }),
      act({ kind: "action", title: "done", assigneeMemberId: me, resolvedAt: now }),
    ]);
    expect(b.actions.map((i) => i.activity.title)).toEqual(["overdue", "later", "my own"]);
    expect(b.actions[0].reason).toMatch(/^Overdue since 2026-12-10\. Assigned by Bea\.$/);
  });

  it("what's next lists teammates' plans, not mine", () => {
    const b = brief([act({ kind: "plan", title: "their plan" }), act({ kind: "plan", title: "my plan", actorMemberId: me })]);
    expect(b.next.map((i) => i.activity.title)).toEqual(["their plan"]);
  });

  it("team pulse is team-level counts only", () => {
    const b = brief([act({ kind: "shipped" }), act({ kind: "shipped", actorMemberId: "m-cy" }), act({ kind: "blocker" })]);
    expect(b.pulse).toEqual([{ teamId: "t-web", teamName: "Web", shipped: 2, openBlockers: 1, activePeople: 2 }]);
    expect(Object.keys(b.pulse[0])).not.toContain("people");
  });

  it("an empty brief says so plainly", () => {
    const b = brief([]);
    expect(b.headline).toBe("A quiet start. Nothing needs you yet.");
    expect(b.keyPoints).toEqual([]);
  });
});

describe("@FR-024 capture validation", () => {
  const base = { kind: "shipped", title: "Shipped it", body: "", url: "", teamId: "", projectId: "", newProjectName: "", visibility: "workspace", assigneeMemberId: "", dueOn: "", followsUpId: "", idempotencyKey: "0b8e3f5c-8a51-4b1e-9d0e-6f7a2b3c4d5e" };
  it("normalizes blanks to null", () => {
    const r = captureSchema.parse(base);
    expect(r).toMatchObject({ body: null, url: null, teamId: null, dueOn: null });
  });
  it("rejects non-http links and blockers with no detail", () => {
    expect(captureSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success).toBe(false);
    expect(captureSchema.safeParse({ ...base, kind: "blocker" }).success).toBe(false);
    expect(captureSchema.safeParse({ ...base, kind: "blocker", body: "Waiting on API keys" }).success).toBe(true);
  });
  it("requires an idempotency key", () => {
    expect(captureSchema.safeParse({ ...base, idempotencyKey: "" }).success).toBe(false);
  });
});

describe("what-moved window", () => {
  const weekdays = [1, 2, 3, 4, 5];
  it("on Monday covers Friday onward in the person's zone", () => {
    expect(movedWindowStart(new Date("2026-12-14T09:00:00Z"), "Africa/Lagos", weekdays).toISOString()).toBe("2026-12-10T23:00:00.000Z");
  });
  it("on Wednesday covers Tuesday onward", () => {
    expect(movedWindowStart(new Date("2026-12-16T09:00:00Z"), "UTC", weekdays).toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });
  it("handles DST (America/Los_Angeles, Mar 9 2026 after the Mar 8 change)", () => {
    expect(movedWindowStart(new Date("2026-03-10T17:00:00Z"), "America/Los_Angeles", weekdays).toISOString()).toBe("2026-03-09T07:00:00.000Z");
    expect(movedWindowStart(new Date("2026-03-09T17:00:00Z"), "America/Los_Angeles", weekdays).toISOString()).toBe("2026-03-06T08:00:00.000Z");
  });
});

describe("@FR-012 team brief", () => {
  it("covers one team only, respects visibility, and has nothing personal", () => {
    const b = buildTeamBrief({
      now,
      viewer,
      windowStart: new Date("2026-12-11T00:00:00Z"),
      states: new Map(),
      myTeams: [],
      teamId: "t-web",
      teamName: "Web",
      activities: [
        act({ kind: "shipped", title: "web shipped" }),
        act({ kind: "shipped", title: "api shipped", visibility: "workspace", teamId: "t-api" }),
        act({ kind: "shipped", title: "private", visibility: "private" }),
        act({ kind: "blocker", title: "web blocker", assigneeMemberId: me }),
        act({ kind: "plan", title: "my plan", actorMemberId: me }),
      ],
    });
    expect(b.moved.map((i) => i.activity.title)).toEqual(["web shipped"]);
    expect(b.attention[0].reason).toBe("Open blocker in Web, waiting on someone.");
    expect(b.next.map((i) => i.activity.title)).toEqual(["my plan"]);
    expect(b.headline).not.toContain("waiting on you");
  });
});

describe("@FR-095 since you were away", () => {
  const wk = [1, 2, 3, 4, 5];
  it("triggers after 2+ unopened working days", () => {
    expect(awayStart("2026-12-09", "2026-12-14", wk)).toBe("2026-12-10"); // Thu, Fri missed
    expect(awayStart("2026-12-11", "2026-12-14", wk)).toBeNull(); // only the weekend passed
    expect(awayStart("2026-12-10", "2026-12-14", wk)).toBeNull(); // one working day (Fri)
    expect(awayStart(null, "2026-12-14", wk)).toBeNull();
  });
});
