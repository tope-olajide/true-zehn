import { describe, expect, it } from "vitest";
import type { RecapMetric, RecapMoment } from "../db/schema/recaps";
import { allowedNumbers, change, isInsufficient, parseChapters, periodLabel, periodRange, previousRange, recapMarkdown, rulesChapters } from "./rules";

const metric = (key: string, value: number, previous: number | null = 0): RecapMetric => ({ key, label: key, value, previous, definition: `${key} counted`, evidence: [{ type: "activity", id: `${key}-1` }] });
const moment = (title: string, date: string, kind: RecapMoment["kind"] = "shipped"): RecapMoment => ({ kind, title, date, evidence: { type: "activity", id: title } });

describe("@FR-060 periods and comparisons", () => {
  it("day, week (Monday start), month, quarter, year, year to date, custom", () => {
    const today = "2026-12-16"; // Wednesday
    expect(periodRange("day", today)).toEqual({ kind: "day", from: today, to: today });
    expect(periodRange("week", today, 1)).toEqual({ kind: "week", from: "2026-12-14", to: "2026-12-20" });
    expect(periodRange("week", today, 0)).toEqual({ kind: "week", from: "2026-12-13", to: "2026-12-19" });
    expect(periodRange("month", today)).toEqual({ kind: "month", from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("quarter", today)).toEqual({ kind: "quarter", from: "2026-10-01", to: "2026-12-31" });
    expect(periodRange("year", today)).toEqual({ kind: "year", from: "2026-01-01", to: "2026-12-31" });
    expect(periodRange("ytd", today)).toEqual({ kind: "ytd", from: "2026-01-01", to: today });
    expect(periodRange("custom", today, 1, { from: "2026-11-03", to: "2026-11-09" })).toEqual({ kind: "custom", from: "2026-11-03", to: "2026-11-09" });
    expect(() => periodRange("custom", today, 1, { from: "2026-11-09", to: "2026-11-03" })).toThrow();
  });
  it("previous periods: same length, calendar months and years", () => {
    expect(previousRange({ kind: "week", from: "2026-12-14", to: "2026-12-20" })).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(previousRange({ kind: "month", from: "2026-03-01", to: "2026-03-31" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(previousRange({ kind: "ytd", from: "2026-01-01", to: "2026-12-16" })).toEqual({ from: "2025-01-01", to: "2025-12-16" });
    expect(previousRange({ kind: "custom", from: "2026-11-03", to: "2026-11-09" })).toEqual({ from: "2026-10-27", to: "2026-11-02" });
  });
  it("labels", () => {
    expect(periodLabel({ kind: "month", from: "2026-12-01", to: "2026-12-31" })).toBe("December 2026");
    expect(periodLabel({ kind: "quarter", from: "2026-10-01", to: "2026-12-31" })).toBe("Q4 2026");
    expect(periodLabel({ kind: "ytd", from: "2026-01-01", to: "2026-12-16" })).toBe("2026 so far");
  });
});

describe("@FR-056 @FR-057 measured numbers and the insufficient-data path", () => {
  it("too little activity means no story", () => {
    expect(isInsufficient([metric("shipped", 1)], [moment("a", "2026-12-14")])).toBe(true);
    expect(isInsufficient([metric("shipped", 3)], [])).toBe(false);
    expect(isInsufficient([metric("shipped", 1)], [moment("a", "2026-12-14"), moment("b", "2026-12-15")])).toBe(false);
  });
  it("comparison wording", () => {
    expect(change({ value: 5, previous: 3 })).toBe("+2 vs the previous period (3)");
    expect(change({ value: 2, previous: 2 })).toBe("same as the previous period");
    expect(change({ value: 2, previous: null })).toBeNull();
  });
});

describe("@FR-058 @FR-061 chapters must cite moments and use only measured numbers", () => {
  const metrics = [metric("shipped", 4, 2), metric("decisions", 1, 0)];
  const moments = [moment("Invoices v2", "2026-12-14"), moment("Chose Postgres", "2026-12-15", "decision")];
  it("allowed numbers come from metrics and moment dates", () => {
    expect([...allowedNumbers(metrics, moments)].sort()).toEqual(["0", "1", "14", "15", "2", "2026", "4", "12"].sort());
  });
  it("accepts a cited, measured chapter and maps refs to evidence", () => {
    const r = parseChapters(JSON.stringify({ chapters: [{ title: "Shipping", text: "The team shipped 4 things, up from 2, starting with Invoices v2 [R1]." }] }), metrics, moments);
    expect(r).toEqual({ ok: true, chapters: [{ title: "Shipping", text: "The team shipped 4 things, up from 2, starting with Invoices v2.", evidence: [{ type: "activity", id: "Invoices v2" }], author: "ai" }] });
  });
  it("rejects invented numbers, missing or unknown citations", () => {
    expect(parseChapters(JSON.stringify({ chapters: [{ title: "Shipping", text: "The team shipped 7 things this period [R1]." }] }), metrics, moments)).toMatchObject({ ok: false, reason: "A chapter used a number that wasn't measured." });
    expect(parseChapters(JSON.stringify({ chapters: [{ title: "Shipping", text: "The team shipped a lot of things this period." }] }), metrics, moments)).toMatchObject({ ok: false });
    expect(parseChapters(JSON.stringify({ chapters: [{ title: "Shipping", text: "The team shipped Invoices v2 this period [R9]." }] }), metrics, moments)).toMatchObject({ ok: false });
  });
  it("rules chapters group moments by kind and stay truthful", () => {
    const c = rulesChapters(moments);
    expect(c.map((x) => x.title)).toEqual(["What shipped", "Decisions made"]);
    expect(c[0].text).toBe("Invoices v2 (2026-12-14).");
  });
});

describe("@FR-102 contribution record export", () => {
  it("Markdown separates numbers, AI story, moments and the human reflection", () => {
    const md = recapMarkdown({ title: "Contribution record: 2026 so far", period: { kind: "ytd", from: "2026-01-01", to: "2026-12-16" }, metrics: [metric("shipped", 4, 2)], moments: [moment("Invoices v2", "2026-12-14")], chapters: [{ title: "Shipping", text: "Shipped 4.", evidence: [{ type: "activity", id: "x" }], author: "ai" }], reflection: "Proud of this." }, (e) => `https://x.test/${e.id}`);
    expect(md).toContain("# Contribution record: 2026 so far");
    expect(md).toContain("- **4** shipped (+2 vs the previous period (2)). _How this was counted: shipped counted_");
    expect(md).toContain("### Shipping");
    expect(md).toContain("- 2026-12-14: [Invoices v2](https://x.test/Invoices v2)");
    expect(md).toContain("## Reflection\n\nProud of this.");
  });
});
