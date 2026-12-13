import { describe, expect, it } from "vitest";
import { checkAnswer, coverageNote, dateRange, keywords, mergeSources, parsePlan, rulesPlan, sourcesPacket, tsQueryText, typeHints, type Source } from "./rules";

const src = (id: string, o: Partial<Source> = {}): Source => ({ type: "activity", id, title: `T${id}`, text: "text", date: "2026-12-10", who: "Ada", href: `/activity/${id}`, score: 0.5, ...o });

describe("@FR-049 planAskQuery: rules planner and date ranges", () => {
  const today = "2026-12-16"; // Wednesday
  it("relative dates", () => {
    expect(dateRange("what shipped today", today)).toEqual({ from: today, to: today });
    expect(dateRange("yesterday's blockers", today)).toEqual({ from: "2026-12-15", to: "2026-12-15" });
    expect(dateRange("this week", today)).toEqual({ from: "2026-12-14", to: today });
    expect(dateRange("last week", today)).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(dateRange("last month", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(dateRange("past 30 days", today)).toEqual({ from: "2026-11-16", to: today });
    expect(dateRange("decisions in march", today)).toEqual({ from: "2026-03-01", to: "2026-03-31" });
    expect(dateRange("anything", today)).toEqual({ from: null, to: null });
  });
  it("keywords drop stop words; type hints follow the wording", () => {
    expect(keywords("Why did we choose Postgres for search last week?")).toEqual(["choose", "postgres", "search"]);
    expect(typeHints("What did we decide about billing?")).toEqual(["activity", "memory"]);
    expect(typeHints("How are our OKRs doing?")).toEqual(["goal", "goal_update"]);
    expect(rulesPlan("What shipped last week?", today)).toMatchObject({ terms: ["shipped"], from: "2026-12-07", types: ["activity"], planner: "rules" });
  });
  it("AI plans are filters only: names map to visible ids, anything else is dropped", () => {
    const base = rulesPlan("billing", "2026-12-16");
    const teams = [{ id: "t1", name: "Payments" }];
    const p = parsePlan(JSON.stringify({ terms: ["invoices", "billing"], from: "2026-12-01", to: "2026-11-01", types: ["memory"], team: "payments", project: "Secret" }), teams, [], base);
    expect(p).toMatchObject({ terms: ["invoices", "billing"], from: "2026-11-01", to: "2026-12-01", types: ["memory"], teamId: "t1", projectId: null, planner: "ai" });
    expect(parsePlan("The answer is 42", teams, [], base)).toBe(base);
    expect(parsePlan(JSON.stringify({ terms: [], answer: "x" }), teams, [], base)).toBe(base);
    expect(parsePlan(JSON.stringify({ terms: ["a b"], types: ["passwords"] }), teams, [], base)).toBe(base);
  });
  it("tsquery text ORs terms and quotes phrases", () => {
    expect(tsQueryText(["postgres", "full text", 'bad"quote'])).toBe('postgres or "full text" or badquote');
  });
});

describe("@FR-050 @FR-051 citations and insufficient evidence", () => {
  const packet = sourcesPacket([src("a"), src("b", { type: "memory" })]);
  it("packets use short refs and never ids", () => {
    expect([...packet.byRef.keys()]).toEqual(["S1", "S2"]);
    expect(packet.text).not.toContain('"id"');
  });
  it("accepts answers whose citations all exist", () => {
    expect(checkAnswer("We chose Postgres [S1], as recorded [S2].", packet.byRef)).toEqual({ status: "answered", text: "We chose Postgres [S1], as recorded [S2].", refs: ["S1", "S2"] });
  });
  it("marks invented or missing citations unverified", () => {
    expect(checkAnswer("We chose Postgres [S9].", packet.byRef).status).toBe("unverified");
    expect(checkAnswer("We chose Postgres.", packet.byRef).status).toBe("unverified");
  });
  it("recognises the insufficient-evidence reply", () => {
    expect(checkAnswer("INSUFFICIENT: No records mention the budget.", packet.byRef)).toEqual({ status: "insufficient", text: "No records mention the budget.", refs: [] });
  });
  it("coverage note states scope, dates and limits", () => {
    const n = coverageNote({ terms: ["billing"], from: "2026-12-01", to: null, types: [], teamId: null, projectId: null, source: null, actorType: null, planner: "rules" }, [src("a"), src("b", { date: "2026-12-02" })], ["activity", "memory"]);
    expect(n).toContain("only records you can see from 2026-12-01 to today");
    expect(n).toContain("2 work, 0 memory");
    expect(n).toContain("Sources date from 2026-12-02 to 2026-12-10");
  });
  it("merges hits and linked records without duplicates, best first", () => {
    const m = mergeSources([src("a", { score: 0.1 }), src("b", { score: 0.9 })], [src("a"), src("g", { type: "goal" })], 3);
    expect(m.map((s) => s.id)).toEqual(["b", "a", "g"]);
  });
});
