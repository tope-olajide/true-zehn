import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { retentionCutoffs } from "./rules";
import { allTables, deletionGaps, EXCLUDED, SECRET_COLUMNS, workspaceTables } from "./tables";

describe("@FR-073 export completeness and deletion cascades", () => {
  it("every table is exported (directly or through its parent) or excluded with a reason", () => {
    const { plans, uncovered } = workspaceTables();
    expect(uncovered).toEqual([]);
    const names = new Set([...plans.map((p) => p.name), ...Object.keys(EXCLUDED)]);
    for (const t of allTables()) expect(names.has(t.name), t.name).toBe(true);
    expect(plans.find((p) => p.name === "mentions")).toMatchObject({ how: "parent", parent: "comments" });
  });
  it("excluded tables really exist (no stale names)", () => {
    const real = new Set(allTables().map((t) => t.name));
    for (const name of Object.keys(EXCLUDED)) expect(real.has(name), name).toBe(true);
  });
  it("deleting a workspace removes every workspace row (ON DELETE CASCADE all the way)", () => {
    expect(deletionGaps()).toEqual([]);
  });
  it("secrets are never exported", () => {
    for (const c of ["secret", "secrets", "token_hash", "backup_codes"]) expect(SECRET_COLUMNS.has(c)).toBe(true);
  });
});

describe("@FR-075 retention", () => {
  const now = new Date("2026-12-16T00:00:00Z");
  it("turns days into cutoffs; missing or 0 keeps forever; audit is kept at least a year", () => {
    const c = retentionCutoffs({ activity: 365, notifications: 30, checkins: 0, audit: 30 }, now);
    expect(c.activity?.toISOString()).toBe("2025-12-16T00:00:00.000Z");
    expect(c.notifications?.toISOString()).toBe("2026-11-16T00:00:00.000Z");
    expect(c.checkins).toBeNull();
    expect(c.ask).toBeNull();
    expect(c.audit?.toISOString()).toBe("2025-12-16T00:00:00.000Z");
  });
  it("ignores nonsense values", () => {
    const c = retentionCutoffs({ activity: -5, notifications: Number.NaN as number }, now);
    expect(c.activity).toBeNull();
    expect(c.notifications).toBeNull();
  });
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === "node_modules" || f.startsWith(".")) return [];
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|mdx?)$/.test(f) ? [p] : [];
  });
}

describe("@FR-077 no SOC 2 claim anywhere", () => {
  it("source and docs never claim SOC 2 certification or compliance", () => {
    const root = join(__dirname, "../../..");
    const claim = /\bSOC ?2\b[^.\n]{0,40}\b(certified|compliant|compliance achieved|audited)\b|\b(certified|compliant)\b[^.\n]{0,20}\bSOC ?2\b/i;
    const denial = /\b(not|never|no|isn't|until|nor|without)\b/i;
    const bad: string[] = [];
    for (const f of [...files(join(root, "src")), ...files(join(root, "docs"))]) {
      if (f.endsWith("governance.test.ts")) continue;
      for (const line of readFileSync(f, "utf8").split("\n")) if (claim.test(line) && !denial.test(line)) bad.push(`${f}: ${line.trim().slice(0, 100)}`);
    }
    expect(bad).toEqual([]);
  });
});
