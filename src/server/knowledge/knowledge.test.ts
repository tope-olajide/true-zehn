import { describe, expect, it } from "vitest";
import { discoveryCandidates, expertiseMap, parseIntro, parsePhrases, radar, similarity } from "./rules";

const now = new Date("2026-12-16T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
const w = (id: string, o: Partial<Parameters<typeof discoveryCandidates>[0]["mine"][number]> = {}) => ({ id, title: `Work ${id}`, kind: "progress", actorMemberId: "me", actorName: "Me", occurredAt: ago(1), teamId: "t1", resolvedAt: null, assigneeMemberId: null, ...o });
const base = { me: "me", now, known: [], dismissed: new Set<string>(), base: "/w/acme" };

describe("@FR-053 discovery candidate rules", () => {
  it("related knowledge: recent work that matches a memory or Library item", () => {
    const mine = [w("a", { title: "Migrating invoice search to Postgres" })];
    const d = discoveryCandidates({ ...base, mine, teamWork: mine, known: [{ type: "memory", id: "m1", title: "Use Postgres full-text search for invoices", text: "" }] });
    expect(d.map((x) => x.kind)).toEqual(["related_knowledge"]);
    expect(d[0].records.map((r) => r.href)).toEqual(["/w/acme/activity/a", "/w/acme/memory/m1"]);
  });
  it("similar work by a teammate, old work ignored", () => {
    const mine = [w("a", { title: "Redesign the onboarding checklist page" })];
    const teamWork = [...mine, w("b", { title: "Onboarding checklist page redesign", actorMemberId: "ada", actorName: "Ada" }), w("c", { title: "Onboarding checklist page redesign v0", actorMemberId: "bo", actorName: "Bo", occurredAt: ago(20) })];
    const d = discoveryCandidates({ ...base, mine, teamWork });
    expect(d).toHaveLength(1);
    expect(d[0].title).toContain("Ada logged similar work");
  });
  it("stuck blockers waiting on me or raised by me, 3+ days; plans that hit someone's blocker", () => {
    const teamWork = [
      w("b1", { kind: "blocker", title: "Need API keys for billing sandbox", actorMemberId: "ada", actorName: "Ada", assigneeMemberId: "me", occurredAt: ago(4) }),
      w("b2", { kind: "blocker", title: "Waiting on design", actorMemberId: "bo", actorName: "Bo", assigneeMemberId: "cy", occurredAt: ago(6) }), // not mine
      w("b3", { kind: "blocker", title: "Billing sandbox keys", actorMemberId: "me", occurredAt: ago(1) }), // too fresh
    ];
    const mine = [w("p1", { kind: "plan", title: "Finish billing sandbox integration" })];
    const d = discoveryCandidates({ ...base, mine, teamWork: [...teamWork, ...mine] });
    expect(d.map((x) => x.kind)).toEqual(["stuck_blocker", "plan_blocked"]);
    expect(d[0].title).toBe("Ada has been waiting on you for 4 days: “Need API keys for billing sandbox”.");
  });
  it("dismissed discoveries never come back; output is capped", () => {
    const teamWork = [w("b1", { kind: "blocker", title: "x", actorMemberId: "ada", actorName: "Ada", assigneeMemberId: "me", occurredAt: ago(4) })];
    expect(discoveryCandidates({ ...base, mine: [], teamWork, dismissed: new Set(["stuck_blocker:b1"]) })).toEqual([]);
    expect(similarity("Ship the thing", "")).toBe(0);
  });
});

describe("@FR-103 blocker radar", () => {
  it("buckets by age and flags people many others wait on", () => {
    const b = (id: string, days: number, actor: string, assignee: string | null) => ({ id, title: id, actorMemberId: actor, actorName: actor, assigneeMemberId: assignee, assigneeName: assignee, teamName: null, occurredAt: ago(days) });
    const r = radar([b("1", 0, "a", "z"), b("2", 3, "b", "z"), b("3", 9, "c", null), b("4", 1, "a", "z")], now);
    expect(r.counts).toEqual({ fresh: 2, stale: 1, stuck: 1 });
    expect(r.rows[0].id).toBe("3");
    expect(r.bottlenecks).toEqual([{ memberId: "z", name: "z", blockers: 3, people: 2 }]);
  });
});

describe("@FR-103 expertise map is opt-in", () => {
  it("only opted-in people appear; declared skills weigh more than shared topics", () => {
    const opted = new Map([["ada", { name: "Ada", skills: ["Postgres"] }], ["bo", { name: "Bo", skills: [] }]]);
    const map = expertiseMap(opted, [
      { memberId: "bo", topics: ["postgres", "pricing"], weight: 1 },
      { memberId: "cy", topics: ["postgres"], weight: 1 }, // not opted in
    ]);
    expect(map.find((t) => t.topic === "postgres")?.people.map((p) => p.name)).toEqual(["Ada", "Bo"]);
    expect(map.flatMap((t) => t.people).some((p) => p.memberId === "cy")).toBe(false);
  });
});

describe("@FR-103 Start here citations and phrasing checks", () => {
  it("intro must cite existing items", () => {
    const refs = new Set(["P1", "P2"]);
    expect(parseIntro(JSON.stringify({ intro: "The team ships invoices [P1] and decided on Postgres [P2]." }), refs)).toEqual({ ok: true, intro: "The team ships invoices [P1] and decided on Postgres [P2].", cited: ["P1", "P2"] });
    expect(parseIntro(JSON.stringify({ intro: "The team ships invoices and more and more." }), refs).ok).toBe(false);
    expect(parseIntro(JSON.stringify({ intro: "The team ships invoices [P9] every week." }), refs).ok).toBe(false);
  });
  it("AI phrasing must keep the record titles, or the rules text stays", () => {
    const d = [{ key: "k", kind: "stuck_blocker" as const, title: "orig", records: [{ type: "activity" as const, id: "1", title: "Need API keys", href: "" }] }];
    expect(parsePhrases(JSON.stringify({ texts: ["Ada still needs you on “Need API keys”."] }), d)).toEqual(["Ada still needs you on “Need API keys”."]);
    expect(parsePhrases(JSON.stringify({ texts: ["Someone needs something from you soon."] }), d)).toEqual([null]);
    expect(parsePhrases("junk", d)).toEqual([null]);
  });
});
