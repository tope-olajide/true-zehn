import { describe, expect, it } from "vitest";
import { dateBounds, decodeCursor, EMPTY_FILTERS, encodeCursor, groupByDay, isFiltered, parseFilters, toQuery } from "./filters";

const U = "0b8e3f5c-8a51-4b1e-9d0e-6f7a2b3c4d5e";

describe("@FR-027 activity filters", () => {
  it("parses valid filters and drops invalid ones", () => {
    const f = parseFilters({ view: "mine", team: U, person: "not-a-uuid", kind: "shipped", source: "github", origin: "automated", actor: "agent", from: "2026-12-01", to: "2026-13-40" });
    expect(f).toEqual({ ...EMPTY_FILTERS, view: "mine", team: U, kind: "shipped", source: "github", origin: "automated", actor: "agent", from: "2026-12-01" });
  });
  it("rejects unknown views, kinds and odd sources", () => {
    expect(parseFilters({ view: "admin", kind: "secret", source: "x; drop table" })).toEqual(EMPTY_FILTERS);
  });
  it("swaps reversed date ranges", () => {
    expect(parseFilters({ from: "2026-12-10", to: "2026-12-01" })).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
  });
  it("round-trips through the canonical query (saved views)", () => {
    const q = "view=teams&from=2026-12-01&project=" + U + "&kind=decision&actor=human";
    const f = parseFilters(new URLSearchParams(q));
    expect(toQuery(f)).toBe("view=teams&from=2026-12-01&project=" + U + "&kind=decision&actor=human");
    expect(parseFilters(new URLSearchParams(toQuery(f)))).toEqual(f);
    expect(isFiltered(EMPTY_FILTERS)).toBe(false);
    expect(toQuery(EMPTY_FILTERS)).toBe("");
  });
  it("turns a local date range into half-open UTC bounds", () => {
    const b = dateBounds({ from: "2026-12-01", to: "2026-12-02" }, (iso) => new Date(`${iso}T00:00:00Z`));
    expect(b.gte?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(b.lt?.toISOString()).toBe("2026-12-03T00:00:00.000Z");
  });
});

describe("paging and grouping", () => {
  it("encodes and decodes keyset cursors", () => {
    const at = new Date("2026-12-12T10:00:00.123Z");
    expect(decodeCursor(encodeCursor(at, U))).toEqual({ at, id: U });
    expect(decodeCursor("garbage")).toBeNull();
    expect(decodeCursor(null)).toBeNull();
  });
  it("groups by day in order", () => {
    const g = groupByDay(["a1", "a2", "b1", "a3"], (s) => s[0]);
    expect(g).toEqual([{ day: "a", items: ["a1", "a2"] }, { day: "b", items: ["b1"] }, { day: "a", items: ["a3"] }]);
  });
});
