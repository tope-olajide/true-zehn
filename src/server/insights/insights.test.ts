import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buckets, compare, countInto, customMetricDefinition, DEFINITIONS, DIMENSIONS, filtersQuery, median, parseInsightFilters, percent, previousRange, summarize, topTopics, weekdays, type MeasuredRows } from "./rules";

const empty: MeasuredRows = { work: [], cleared: [], updates: [], milestones: [], learned: [], saved: [], decisionsMem: [], cis: [] };

describe("@FR-104 filters and comparisons", () => {
  it("defaults to this month; reads team, project, topic and My insights; ignores junk", () => {
    const f = parseInsightFilters({ team: "11111111-1111-1111-1111-111111111111", project: "nope", topic: " Postgres ", mine: "1" }, "2026-12-16");
    expect(f.period).toEqual({ kind: "month", from: "2026-12-01", to: "2026-12-31" });
    expect(f.team).toBe("11111111-1111-1111-1111-111111111111");
    expect(f.project).toBeNull();
    expect(f.topic).toBe("postgres");
    expect(f.mine).toBe(true);
    expect(parseInsightFilters({ period: "custom", from: "2026-12-10", to: "2026-12-01" }, "2026-12-16").period.kind).toBe("month");
    expect(filtersQuery(parseInsightFilters({ period: "custom", from: "2026-11-01", to: "2026-11-30", mine: "1" }, "2026-12-16"))).toBe("period=custom&from=2026-11-01&to=2026-11-30&mine=1");
  });

  it("the previous period has the same shape", () => {
    expect(previousRange({ kind: "month", from: "2026-12-01", to: "2026-12-31" })).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(previousRange({ kind: "week", from: "2026-12-14", to: "2026-12-20" })).toEqual({ from: "2026-12-07", to: "2026-12-13" });
  });

  it("comparison text is the exact difference, or nothing when it can't be compared", () => {
    expect(compare(7, 4)).toBe("+3 vs the previous period (4)");
    expect(compare(2, 5)).toBe("-3 vs the previous period (5)");
    expect(compare(3, 3)).toBe("same as the previous period");
    expect(compare(null, 3)).toBeNull();
  });

  it("buckets: days up to 2 weeks, weeks up to 120 days, months beyond", () => {
    expect(buckets({ from: "2026-12-14", to: "2026-12-20" })).toHaveLength(7);
    const w = buckets({ from: "2026-12-01", to: "2026-12-31" });
    expect(w.map((b) => b.from)).toEqual(["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"]);
    expect(w.at(-1)?.to).toBe("2026-12-31");
    expect(buckets({ from: "2026-01-01", to: "2026-12-16" })).toHaveLength(12);
    expect(countInto(w, ["2026-12-01", new Date("2026-12-09T10:00:00Z"), "2026-12-31", "2027-01-01", null])).toEqual([1, 1, 0, 0, 1]);
  });

  it("helpers", () => {
    expect(weekdays("2026-12-14", "2026-12-20")).toBe(5);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(percent(1, 3)).toBe(33);
    expect(percent(1, 0)).toBeNull();
    expect(topTopics([{ topics: ["db", "ux"] }, { topics: ["db"] }])).toEqual(["db", "ux"]);
  });
});

describe("@FR-063 definitions match what is counted", () => {
  const r = { from: "2026-12-14", to: "2026-12-20" };
  const bs = buckets(r);
  const m: MeasuredRows = {
    ...empty,
    work: [
      { kind: "shipped", at: "2026-12-14", agent: false, crossTeam: false },
      { kind: "shipped", at: "2026-12-15", agent: true, crossTeam: false },
      { kind: "blocker", at: "2026-12-15", agent: false, crossTeam: true },
      { kind: "blocker", at: "2026-12-16", agent: false, crossTeam: false },
      { kind: "decision", at: "2026-12-16", agent: false, crossTeam: false },
      { kind: "progress", at: "2026-12-17", agent: false, crossTeam: false },
    ],
    milestones: [{ at: "2026-12-18" }],
    cleared: [
      { raised: "2026-12-10T00:00:00Z", resolved: "2026-12-14T00:00:00Z" },
      { raised: "2026-12-12T00:00:00Z", resolved: "2026-12-14T00:00:00Z" },
    ],
    updates: [
      { goalId: "g1", at: "2026-12-14" },
      { goalId: "g2", at: "2026-12-15" },
    ],
    learned: [{ at: "2026-12-15", topics: ["postgres"] }],
    saved: [{ at: "2026-12-14", topics: ["postgres", "indexing"] }],
    decisionsMem: [{ at: "2026-12-17" }],
    cis: [{ at: "2026-12-14" }, { at: "2026-12-15" }, { at: "2026-12-15" }],
  };
  const s = summarize(m, new Set(["g2"]), 2, r, bs);

  it("every dimension has a definition and a summary", () => {
    expect(Object.keys(DEFINITIONS).sort()).toEqual([...DIMENSIONS].sort());
    expect(Object.keys(s).sort()).toEqual([...DIMENSIONS].sort());
    for (const d of DIMENSIONS) expect(DEFINITIONS[d].definition.length).toBeGreaterThan(40);
  });

  it("delivery = shipped work + milestones done", () => {
    expect(s.delivery).toMatchObject({ value: 3, shipped: 2, milestones: 1 });
    expect(s.delivery.series.reduce((a, b) => a + b, 0)).toBe(3);
  });
  it("blockers raised, cleared, median days to clear", () => {
    expect(s.blockers).toMatchObject({ value: 2, cleared: 2, medianDays: 3 });
  });
  it("check-in participation = check-ins / (people × weekdays)", () => {
    expect(s.rhythm).toMatchObject({ value: 3, participation: 30 });
  });
  it("decisions = logged decisions + Memory decisions", () => {
    expect(s.decisions.value).toBe(2);
  });
  it("collaboration = cross-team blockers + updates on shared goals", () => {
    expect(s.collaboration).toMatchObject({ value: 2, crossBlockers: 1, sharedUpdates: 1 });
  });
  it("focus balance shares add up to all work; agents are a share, never people", () => {
    expect(s.balance.value).toBe(6);
    expect(s.balance.kinds.reduce((a, [, n]) => a + n, 0)).toBe(6);
    expect(s.agents).toMatchObject({ value: 1, share: 17 });
  });
  it("learning counts completed items; topics from completed and saved", () => {
    expect(s.learning).toMatchObject({ value: 1, saved: 1, topics: ["postgres", "indexing"] });
  });
  it("an empty period is all zeros, never an error", () => {
    const z = summarize(empty, new Set(), 0, r, bs);
    expect(z.rhythm.participation).toBeNull();
    expect(z.blockers.medianDays).toBeNull();
    expect(z.agents.share).toBeNull();
  });
});

describe("@FR-064 custom metrics are whitelisted filters with a plain definition", () => {
  it("describes exactly the filters it counts", () => {
    expect(customMetricDefinition({ kind: "shipped", source: "github", actorType: "agent" }, "Mobile Launch")).toBe("Activity records in category Shipped, from github, in project Mobile Launch, by agents, in the period, that you can see.");
    expect(customMetricDefinition({ kind: null, source: "manual", actorType: "any" }, null)).toBe("Activity records in any category, logged by hand, in the period, that you can see.");
  });
});

describe("@FR-063 no per-person ranking", () => {
  it("the Insights code never groups or orders by a person", () => {
    for (const f of ["service.ts", "rules.ts"]) {
      const src = readFileSync(join(__dirname, f), "utf8");
      expect(src).not.toMatch(/groupBy\(/);
      expect(src).not.toMatch(/orderBy\([^)]*(memberId|MemberId|userId)/);
    }
    const page = readFileSync(join(__dirname, "../../app/w/[workspace]/insights/page.tsx"), "utf8");
    expect(page).not.toMatch(/leaderboard|top contributors|most active/i);
  });
});
