/**
 * Insights rules (FR-063, FR-064, FR-104), pure: filters, time buckets, comparisons and the
 * definition of every measure. The service counts exactly what these definitions say; a unit
 * test keeps the two together. Nothing here groups by person: Insights never ranks people.
 */
import type { PeriodKind, RecapPeriod } from "../db/schema/recaps";
import { periodLabel, periodRange, previousRange } from "../recaps/rules";

export { periodLabel, previousRange };

const DAY = 86_400_000;
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const UUID = /^[0-9a-f-]{36}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const INSIGHT_PERIODS = ["week", "month", "quarter", "ytd", "year", "custom"] as const satisfies readonly PeriodKind[];

export type InsightFilters = { period: RecapPeriod; team: string | null; project: string | null; topic: string | null; mine: boolean };

/** Reads filters from the query string. Unknown values fall back to defaults; custom needs both dates. */
export function parseInsightFilters(sp: Record<string, string | string[] | undefined>, today: string, weekStart = 1): InsightFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const kind = (INSIGHT_PERIODS as readonly string[]).includes(one("period")) ? (one("period") as PeriodKind) : "month";
  let period: RecapPeriod;
  try {
    period = kind === "custom" ? periodRange("custom", today, weekStart, DATE.test(one("from")) && DATE.test(one("to")) ? { from: one("from"), to: one("to") } : undefined) : periodRange(kind, today, weekStart);
  } catch {
    period = periodRange("month", today, weekStart);
  }
  const topic = one("topic").trim().toLowerCase().slice(0, 40);
  return { period, team: UUID.test(one("team")) ? one("team") : null, project: UUID.test(one("project")) ? one("project") : null, topic: topic || null, mine: one("mine") === "1" };
}

export function filtersQuery(f: InsightFilters): string {
  const q = new URLSearchParams({ period: f.period.kind });
  if (f.period.kind === "custom") {
    q.set("from", f.period.from);
    q.set("to", f.period.to);
  }
  if (f.team) q.set("team", f.team);
  if (f.project) q.set("project", f.project);
  if (f.topic) q.set("topic", f.topic);
  if (f.mine) q.set("mine", "1");
  return q.toString();
}

export type Bucket = { from: string; to: string; label: string };

/** Days for up to 14 days, weeks (from the period start) up to 120 days, then calendar months. */
export function buckets(p: { from: string; to: string }): Bucket[] {
  const start = parse(p.from);
  const end = parse(p.to);
  const days = Math.round((end - start) / DAY) + 1;
  const out: Bucket[] = [];
  const short = (t: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(t));
  if (days <= 14) {
    for (let t = start; t <= end; t += DAY) out.push({ from: iso(t), to: iso(t), label: short(t, { day: "numeric", month: "short" }) });
  } else if (days <= 120) {
    for (let t = start; t <= end; t += 7 * DAY) out.push({ from: iso(t), to: iso(Math.min(end, t + 6 * DAY)), label: short(t, { day: "numeric", month: "short" }) });
  } else {
    const d = new Date(start);
    for (let y = d.getUTCFullYear(), m = d.getUTCMonth(); Date.UTC(y, m, 1) <= end; m++) {
      const a = Math.max(start, Date.UTC(y, m, 1));
      const b = Math.min(end, Date.UTC(y, m + 1, 0));
      out.push({ from: iso(a), to: iso(b), label: short(a, { month: "short" }) });
    }
  }
  return out;
}

/** Counts dates (YYYY-MM-DD or Date) into buckets; dates outside every bucket are ignored. */
export function countInto(bs: Bucket[], dates: (string | Date | null)[]): number[] {
  const counts = bs.map(() => 0);
  for (const d of dates) {
    if (!d) continue;
    const day = d instanceof Date ? d.toISOString().slice(0, 10) : d.slice(0, 10);
    const i = bs.findIndex((b) => day >= b.from && day <= b.to);
    if (i >= 0) counts[i]++;
  }
  return counts;
}

/** Monday to Friday in the range, inclusive. */
export function weekdays(from: string, to: string): number {
  let n = 0;
  for (let t = parse(from); t <= parse(to); t += DAY) {
    const w = new Date(t).getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Whole percent, or null when there's nothing to divide by. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export function compare(value: number | null, previous: number | null, unit = ""): string | null {
  if (value === null || previous === null) return null;
  const d = Math.round((value - previous) * 10) / 10;
  if (d === 0) return "same as the previous period";
  return `${d > 0 ? "+" : ""}${d}${unit} vs the previous period (${previous}${unit})`;
}

// Definitions --------------------------------------------------------------------------------------

export const DIMENSIONS = ["delivery", "goals", "blockers", "rhythm", "learning", "decisions", "collaboration", "balance", "agents"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** What each card counts. Shown under "How this was counted"; the service implements exactly this. */
export const DEFINITIONS: Record<Dimension, { title: string; measure: string; definition: string }> = {
  delivery: { title: "Delivery", measure: "things shipped", definition: "Work logged as Shipped in the period (by hand, from GitHub, or by agents), plus goal milestones marked done in the period." },
  goals: { title: "Goals", measure: "goal updates", definition: "Updates published on goals you can see during the period. Status counts are each active goal's current status. Stale means no update for 14 days or more." },
  blockers: { title: "Blockers", measure: "blockers raised", definition: "Work logged as Blocker in the period. Cleared counts blockers resolved in the period, whenever raised. Time to clear is the median days from raised to resolved, only for blockers with both times." },
  rhythm: { title: "Check-in rhythm", measure: "check-ins", definition: "Check-ins submitted in the period. Participation is check-ins divided by people in scope times weekdays; leave and holidays aren't removed, so 100% isn't expected. Private reflections and energy are never counted." },
  learning: { title: "Learning", measure: "things learned", definition: "Library items marked Completed in the period, and items saved in the period. Topics are the most common topics on those items." },
  decisions: { title: "Decisions", measure: "decisions", definition: "Work logged as Decision in the period, plus decision records saved to Memory in the period." },
  collaboration: { title: "Collaboration", measure: "cross-team dependencies", definition: "Blockers raised in the period that wait on someone outside the blocker's team, plus updates in the period on goals shared with other teams (stakeholder teams or contributors)." },
  balance: { title: "Focus balance", measure: "records of work", definition: "All work logged in the period, split by category. A share, not a score: more records don't mean more value." },
  agents: { title: "Agent contributions", measure: "records by agents", definition: "Work logged by agent teammates in the period, and their share of all work logged. Agents are never counted as people." },
};

export const MARKER_CAVEAT = "Markers show when something changed. They don't show that it caused what came after.";

const KIND_LABELS: Record<string, string> = { shipped: "Shipped", progress: "Progress", decision: "Decision", blocker: "Blocker", plan: "Plan", action: "Action" };
export const activityKindLabel = (k: string) => KIND_LABELS[k] ?? k;

export function customMetricDefinition(m: { kind: string | null; source: string | null; actorType: "any" | "human" | "agent" }, projectName: string | null): string {
  const parts = [m.kind ? `in category ${activityKindLabel(m.kind)}` : "in any category"];
  if (m.source) parts.push(m.source === "manual" ? "logged by hand" : `from ${m.source}`);
  if (projectName) parts.push(`in project ${projectName}`);
  if (m.actorType !== "any") parts.push(m.actorType === "agent" ? "by agents" : "by people");
  return `Activity records ${parts.join(", ")}, in the period, that you can see.`;
}

// Summaries ------------------------------------------------------------------------------------------

type At = Date | string | null;
/** Rows one period's queries return (see service.ts `measure`). No person ids: nothing can rank people. */
export type MeasuredRows = {
  work: { kind: string; at: At; agent: boolean; crossTeam: boolean }[];
  cleared: { raised: At; resolved: At }[];
  updates: { goalId: string; at: At }[];
  milestones: { at: At }[];
  learned: { at: At; topics: string[] }[];
  saved: { at: At; topics: string[] }[];
  decisionsMem: { at: At }[];
  cis: { at: At }[];
};

export type InsightCard = {
  key: string;
  value: number | null;
  previous: number | null;
  lines: { label: string; value: string }[];
  series: number[];
  share?: { label: string; value: number; percent: number }[];
};

export function topTopics(rows: { topics: string[] }[], n = 3): string[] {
  const c = new Map<string, number>();
  for (const r of rows) for (const t of r.topics ?? []) c.set(t, (c.get(t) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([t]) => t);
}
/** Turns one period's rows into the nine cards' numbers (pure apart from its inputs). */
export function summarize(m: MeasuredRows, sharedGoalIds: Set<string>, people: number, r: { from: string; to: string }, bs: Bucket[]) {
  const shipped = m.work.filter((w) => w.kind === "shipped");
  const blockers = m.work.filter((w) => w.kind === "blocker");
  const decisions = m.work.filter((w) => w.kind === "decision");
  const agents = m.work.filter((w) => w.agent);
  const cross = blockers.filter((w) => w.crossTeam);
  const sharedUpdates = m.updates.filter((u) => sharedGoalIds.has(u.goalId));
  const clearDays = m.cleared.filter((c) => c.raised && c.resolved).map((c) => Math.max(0, (new Date(c.resolved!).getTime() - new Date(c.raised!).getTime()) / 86_400_000));
  const med = median(clearDays);
  const rhythmPct = percent(m.cis.length, people * weekdays(r.from, r.to));
  const kinds = new Map<string, number>();
  for (const w of m.work) kinds.set(w.kind, (kinds.get(w.kind) ?? 0) + 1);
  return {
    delivery: { value: shipped.length + m.milestones.length, shipped: shipped.length, milestones: m.milestones.length, series: countInto(bs, [...shipped.map((w) => w.at), ...m.milestones.map((x) => x.at)]) },
    goals: { value: m.updates.length, series: countInto(bs, m.updates.map((u) => u.at)) },
    blockers: { value: blockers.length, cleared: m.cleared.length, medianDays: med === null ? null : Math.round(med * 10) / 10, series: countInto(bs, blockers.map((w) => w.at)) },
    rhythm: { value: m.cis.length, participation: rhythmPct, series: countInto(bs, m.cis.map((c) => c.at)) },
    learning: { value: m.learned.length, saved: m.saved.length, topics: topTopics([...m.learned, ...m.saved]), series: countInto(bs, m.learned.map((l) => l.at)) },
    decisions: { value: decisions.length + m.decisionsMem.length, series: countInto(bs, [...decisions.map((w) => w.at), ...m.decisionsMem.map((x) => x.at)]) },
    collaboration: { value: cross.length + sharedUpdates.length, crossBlockers: cross.length, sharedUpdates: sharedUpdates.length, series: countInto(bs, [...cross.map((w) => w.at), ...sharedUpdates.map((u) => u.at)]) },
    balance: { value: m.work.length, kinds: [...kinds.entries()].sort((a, b) => b[1] - a[1]), series: countInto(bs, m.work.map((w) => w.at)) },
    agents: { value: agents.length, share: percent(agents.length, m.work.length), series: countInto(bs, agents.map((w) => w.at)) },
  };
}


