import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RecapChapter, RecapMetric, RecapMoment } from "../db/schema/recaps";
import { pdfSafe, recapPdf } from "./pdf";
import { compareMetrics, recapMarkdown } from "./rules";
import { fileName, storySlides, toSnapshot } from "./snapshot";

const metric = (key: string, label: string, value: number, previous: number | null = null): RecapMetric => ({ key, label, value, previous, definition: `Definition of ${label}.`, evidence: [{ type: "activity", id: `id-${key}` }] });
const metrics = [metric("shipped", "things shipped", 4, 2), metric("decisions", "decisions", 1, 0), metric("learning", "things learned", 3), metric("memories", "memories recorded", 2), metric("checkins", "check-ins", 12, 9)];
const moments: RecapMoment[] = [
  { kind: "shipped", title: "Invoices v2", date: "2026-12-14", evidence: { type: "activity", id: "11111111-1111-1111-1111-111111111111" } },
  { kind: "decision", title: "Chose Postgres – for search", date: "2026-12-15", evidence: { type: "memory", id: "22222222-2222-2222-2222-222222222222" } },
];
const chapters: RecapChapter[] = [{ title: "Shipping", text: "Shipped 4 things, up from 2.", evidence: [moments[0].evidence], author: "ai" }];
const recap = { title: "Your recap, December 2026", kind: "recap" as const, status: "ready" as const, period: { kind: "month" as const, from: "2026-12-01", to: "2026-12-31" }, metrics, moments, chapters, reflection: "Proud of invoices.", model: "claude-haiku-5-5", generatedAt: new Date("2026-12-16T10:00:00Z") };
const titles = new Map([["activity:11111111-1111-1111-1111-111111111111", "Invoices v2"]]);
const snap = toSnapshot(recap, titles, { workspace: "Acme", author: "Ada", sharedAt: null });

describe("@FR-059 @FR-062 one export model: numbers match everywhere", () => {
  it("snapshot numbers are the stored metric values; no record ids leave the app", () => {
    expect(snap.numbers.map((n) => [n.key, n.value, n.previous])).toEqual(metrics.map((m) => [m.key, m.value, m.previous]));
    expect(snap.chapters[0].evidence).toEqual(["Invoices v2"]);
    const json = JSON.stringify(snap);
    for (const id of ["11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "id-shipped"]) expect(json).not.toContain(id);
  });

  it("the PDF carries every number with its label, the story and the reflection", async () => {
    const bytes = await recapPdf(snap);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const { extractText, getDocumentProxy } = await import("unpdf");
    const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: true });
    const flat = text.replace(/\s+/g, " ");
    for (const m of metrics) expect(flat).toContain(`${m.value} ${m.label}`);
    expect(flat).toContain("Shipped 4 things, up from 2.");
    expect(flat).toContain("Proud of invoices.");
    expect(flat).toContain("Chose Postgres - for search");
  });

  it("Markdown shows the same numbers", () => {
    const md = recapMarkdown(recap, (e) => `https://x.test/${e.id}`);
    for (const m of metrics) expect(md).toContain(`**${m.value}** ${m.label}`);
  });

  it("PDF text is made safe for the standard font", () => {
    expect(pdfSafe("“Hi” — it’s 5 → 6…")).toBe('"Hi" - it\'s 5 -> 6...');
    expect(pdfSafe("Café 東京")).toBe("Café ");
    expect(fileName("Your recap: Q4/2026!")).toBe("Your-recap-Q42026");
  });
});

describe("@FR-058 story mode slides", () => {
  it("cover first, numbers four to a slide, chapters, moments, reflection, then the end", () => {
    const s = storySlides(snap);
    expect(s.map((x) => x.type)).toEqual(["cover", "numbers", "numbers", "chapter", "moments", "reflection", "end"]);
    const nums = s.filter((x) => x.type === "numbers");
    expect(nums.flatMap((x) => (x.type === "numbers" ? x.numbers.map((n) => n.value) : []))).toEqual(metrics.map((m) => m.value));
  });

  it("an insufficient recap still ends honestly", () => {
    const s = storySlides({ ...snap, status: "insufficient", chapters: [], moments: [], reflection: null, numbers: [] });
    expect(s.map((x) => x.type)).toEqual(["cover", "end"]);
    expect(s[1].type === "end" && s[1].text).toMatch(/Not enough happened/);
  });
});

describe("@FR-060 compare periods", () => {
  it("lines up metrics by key, second minus first", () => {
    const rows = compareMetrics([metric("shipped", "things shipped", 4), metric("decisions", "decisions", 1)], [metric("shipped", "things shipped", 7), metric("learning", "things learned", 2)]);
    expect(rows).toEqual([
      { key: "shipped", label: "things shipped", a: 4, b: 7, diff: 3 },
      { key: "decisions", label: "decisions", a: 1, b: null, diff: -1 },
      { key: "learning", label: "things learned", a: null, b: 2, diff: 2 },
    ]);
  });
});

// The share page must never wake the database: walk its value imports and fail on the db client.
const root = resolve(__dirname, "../../..");
function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(root, "src", spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}
function walk(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?from\s+)?["']([^"']+)["']/gm)) {
    const next = resolveImport(file, m[1]);
    if (next) walk(next, seen);
  }
  return seen;
}
function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? filesIn(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
}

describe("@FR-059 @FR-067 the share page makes no database calls", () => {
  it("nothing under src/app/r imports the database or a service", () => {
    const entries = filesIn(join(root, "src/app/r"));
    expect(entries.length).toBeGreaterThanOrEqual(4);
    const all = new Set<string>();
    for (const e of entries) for (const f of walk(e)) all.add(f.replace(/\\/g, "/"));
    const bad = [...all].filter((f) => /src\/server\/db\/(index|client)|src\/server\/db\.ts|\/service\.ts$|\/auth\//.test(f));
    expect(bad).toEqual([]);
  });
});
