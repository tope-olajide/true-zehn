import { describe, expect, it } from "vitest";
import { canManageMemory, canSeeMemory, cleanFields, cleanQuery, composeBody, groupRecords, headlineOf, supersedeChain, supersedeVisibilityOk, type MemoryViewer } from "./rules";

describe("@FR-048 templates", () => {
  it("keeps only template fields and reports the first missing required one", () => {
    expect(cleanFields("decision", { decision: "  Use Postgres ", context: "Need search", evil: "x" })).toEqual({ fields: { decision: "Use Postgres", context: "Need search" }, missing: null });
    expect(cleanFields("decision", { context: "only context" }).missing).toBe("decision");
    expect(cleanFields("lesson", { learned: "Ship behind flags" }).missing).toBeNull();
    expect(cleanFields("process", {}).missing).toBe("steps");
  });
  it("composes labelled plain text in template order and a one-line headline", () => {
    const f = { rationale: "Fast", decision: "Use Postgres", context: "Need search" };
    expect(composeBody("decision", f)).toBe("Context: Need search\n\nDecision: Use Postgres\n\nRationale: Fast");
    expect(headlineOf("decision", f)).toBe("Use Postgres");
    expect(headlineOf("lesson", { learned: "Flags\nsave  weekends" })).toBe("Flags save weekends");
  });
});

describe("@FR-048 evidence and records follow permissions", () => {
  const v = (o: Partial<MemoryViewer> = {}): MemoryViewer => ({ memberId: "me", teamIds: new Set(["t1"]), leadOf: new Set(), isAdmin: false, canWrite: true, ...o });
  it("private, team and workspace visibility", () => {
    expect(canSeeMemory(v(), { ownerMemberId: "x", visibility: "private", teamId: "t1" })).toBe(false);
    expect(canSeeMemory(v(), { ownerMemberId: "me", visibility: "private", teamId: null })).toBe(true);
    expect(canSeeMemory(v(), { ownerMemberId: "x", visibility: "team", teamId: "t1" })).toBe(true);
    expect(canSeeMemory(v(), { ownerMemberId: "x", visibility: "team", teamId: "t2" })).toBe(false);
    expect(canSeeMemory(v({ isAdmin: true }), { ownerMemberId: "x", visibility: "private", teamId: null })).toBe(false);
  });
  it("owner, team lead or admin manage; read-only never", () => {
    const team = { ownerMemberId: "x", visibility: "team" as const, teamId: "t1" };
    expect(canManageMemory(v(), team)).toBe(false);
    expect(canManageMemory(v({ leadOf: new Set(["t1"]) }), team)).toBe(true);
    expect(canManageMemory(v({ isAdmin: true }), team)).toBe(true);
    expect(canManageMemory(v({ memberId: "x" }), team)).toBe(true);
    expect(canManageMemory(v({ memberId: "x", canWrite: false }), team)).toBe(false);
  });
  it("a replacement must reach everyone who could see the old record", () => {
    const old = { ownerMemberId: "me", visibility: "team" as const, teamId: "t1" };
    expect(supersedeVisibilityOk({ ...old }, old)).toBe(true);
    expect(supersedeVisibilityOk({ ...old, visibility: "workspace" }, old)).toBe(true);
    expect(supersedeVisibilityOk({ ...old, visibility: "private" }, old)).toBe(false);
    expect(supersedeVisibilityOk({ ...old, teamId: "t2" }, old)).toBe(false);
  });
});

describe("@FR-052 search and browsing", () => {
  it("cleans search text for websearch_to_tsquery", () => {
    expect(cleanQuery('  postgres  "full text" -mysql; DROP TABLE x;  ')).toBe('postgres "full text" -mysql DROP TABLE x');
    expect(cleanQuery("a".repeat(500))).toHaveLength(120);
  });
  it("groups by project, topic (multi) and month", () => {
    const rows = [
      { id: "1", projectName: "Billing", topics: ["db", "search"], decidedOn: "2026-11-02", createdAt: new Date("2026-11-02") },
      { id: "2", projectName: null, topics: [], decidedOn: null, createdAt: new Date("2026-12-10") },
    ];
    expect(groupRecords(rows, "project").map((g) => g.key)).toEqual(["Billing", "No project"]);
    expect(groupRecords(rows, "topic").map((g) => [g.key, g.rows.length])).toEqual([["db", 1], ["search", 1], ["No topic", 1]]);
    expect(groupRecords(rows, "month").map((g) => g.key)).toEqual(["2026-12", "2026-11"]);
    expect(groupRecords(rows, "none")[0].rows).toHaveLength(2);
  });
  it("follows supersedes both ways and survives cycles", () => {
    const all = [
      { id: "a", supersedesId: null },
      { id: "b", supersedesId: "a" },
      { id: "c", supersedesId: "b" },
    ];
    expect(supersedeChain(all, "b").map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(supersedeChain([{ id: "x", supersedesId: "y" }, { id: "y", supersedesId: "x" }], "x").length).toBeLessThanOrEqual(2);
  });
});
