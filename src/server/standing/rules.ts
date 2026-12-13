/**
 * Standing Questions rules (FR-098), pure: presets, schedule kinds (regular and "before my 1:1"),
 * answer diffs, and who may see or subscribe to a question. Unit-tested.
 */
import type { SourceType } from "../db/schema/ask";
import type { AnswerDiff, OneOnOne } from "../db/schema/standing";

export type Preset = { id: string; label: string; question: string; types: SourceType[]; days: number[]; time: string; kind: "schedule" | "before_1on1" };

/** The preset library. Times are local; days use 0 = Sunday. */
export const PRESETS: Preset[] = [
  { id: "blockers", label: "Blockers in my team", question: "What's blocking my team right now?", types: ["activity", "checkin"], days: [1, 2, 3, 4, 5], time: "08:45", kind: "schedule" },
  { id: "shipped", label: "What shipped this week", question: "What did my team ship this week?", types: ["activity", "goal_update"], days: [5], time: "16:00", kind: "schedule" },
  { id: "decisions", label: "Decisions this week", question: "What decisions were made this week, and why?", types: ["activity", "memory"], days: [5], time: "15:00", kind: "schedule" },
  { id: "goals", label: "Goals at risk", question: "Which goals are at risk or behind, and what's in the way?", types: ["goal", "goal_update"], days: [1], time: "09:00", kind: "schedule" },
  { id: "learned", label: "What we learned", question: "What did the team learn or read this week?", types: ["learning", "memory", "checkin"], days: [5], time: "14:00", kind: "schedule" },
  { id: "one-on-one", label: "Before my 1:1", question: "What have I worked on, decided and been blocked by since my last 1:1?", types: [], days: [], time: "09:00", kind: "before_1on1" },
];

export const LEAD_OPTIONS = [30, 60, 120, 1440] as const;

/** For "before my 1:1": the delivery slot is the meeting time minus the lead, possibly the day before. */
export function oneOnOneSlot(o: OneOnOne): { time: string; days: number[] } {
  const [h, m] = o.time.split(":").map(Number);
  let mins = h * 60 + m - o.leadMinutes;
  let day = o.weekday;
  while (mins < 0) {
    mins += 1440;
    day = (day + 6) % 7;
  }
  const t = Math.floor(mins / 15) * 15; // round down to the slot grid so it's never late
  return { time: `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`, days: [day] };
}

/** What changed since the subscriber's previous answer: sources that are new, and how many dropped out. */
export function answerDiff(previous: string[] | null, next: string[]): AnswerDiff {
  if (!previous) return { first: true, added: [], removed: 0 };
  const prev = new Set(previous);
  const now = new Set(next);
  return { first: false, added: next.filter((k) => !prev.has(k)), removed: previous.filter((k) => !now.has(k)).length };
}

export function diffSummary(d: AnswerDiff): string {
  if (d.first) return "First answer.";
  if (!d.added.length && !d.removed) return "Nothing new since the last answer.";
  const parts: string[] = [];
  if (d.added.length) parts.push(`${d.added.length} new ${d.added.length === 1 ? "record" : "records"}`);
  if (d.removed) parts.push(`${d.removed} no longer relevant`);
  return `${parts.join(", ")} since the last answer.`;
}

export type QuestionAccess = { ownerMemberId: string; visibility: "private" | "team" | "workspace"; teamId: string | null };

/** Private questions: owner only. Team: the scope team. Workspace: everyone. */
export function canSeeQuestion(v: { memberId: string; teamIds: Set<string> }, q: QuestionAccess): boolean {
  if (q.ownerMemberId === v.memberId) return true;
  if (q.visibility === "workspace") return true;
  return q.visibility === "team" && q.teamId !== null && v.teamIds.has(q.teamId);
}

/** Groups subscribers whose visible sources are identical, so each distinct view costs one AI call. */
export function groupByView<T extends { keys: string[] }>(views: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const v of views) {
    const k = [...v.keys].sort().join("|");
    groups.set(k, [...(groups.get(k) ?? []), v]);
  }
  return [...groups.values()];
}

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function describeSchedule(q: { kind: "schedule" | "before_1on1"; time: string; days: number[]; oneOnOne: OneOnOne | null }): string {
  if (q.kind === "before_1on1" && q.oneOnOne) {
    const lead = q.oneOnOne.leadMinutes >= 1440 ? "the day before" : `${q.oneOnOne.leadMinutes >= 60 ? `${q.oneOnOne.leadMinutes / 60} h` : `${q.oneOnOne.leadMinutes} min`} before`;
    return `${lead} my 1:1 (${DAY_NAMES[q.oneOnOne.weekday]} ${q.oneOnOne.time})`;
  }
  const days = q.days.length === 7 ? "Every day" : q.days.length === 5 && [1, 2, 3, 4, 5].every((d) => q.days.includes(d)) ? "Weekdays" : q.days.map((d) => DAY_NAMES[d]).join(", ");
  return `${days} at ${q.time}`;
}
