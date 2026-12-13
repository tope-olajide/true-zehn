/**
 * Goal Journals rules (FR-041 to FR-045, FR-084, FR-097). Pure: roll-up maths, at-risk signals,
 * cadence dates, the evidence gap note, and who may see or change a goal. Unit-tested.
 */
import type { GoalCadence, GoalStatus, GoalVisibility, ProgressMode } from "../db/schema/goals";

export const MAX_DEPTH = 2; // 0, 1, 2 = three levels

export const STATUS_LABELS: Record<GoalStatus, string> = { not_started: "Not started", on_track: "On track", at_risk: "At risk", off_track: "Off track", done: "Done" };
export const CADENCE_LABELS: Record<GoalCadence, string> = { none: "No reminders", weekly: "Every week", biweekly: "Every 2 weeks", monthly: "Every month" };

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Metric progress from start, current and target. Works for "reduce to" targets too. */
export function metricProgress(start: number | null, current: number | null, target: number | null): number {
  if (start === null || target === null || current === null || start === target) return current !== null && target !== null && current === target ? 100 : 0;
  return round1(clamp(((current - start) / (target - start)) * 100));
}

export type RollupChild = { progress: number; archived: boolean; status: GoalStatus };

/** Roll-up: the plain average of active children (done counts as 100). Null when there are none. */
export function rollup(children: RollupChild[]): number | null {
  const live = children.filter((c) => !c.archived);
  if (!live.length) return null;
  return round1(live.reduce((s, c) => s + (c.status === "done" ? 100 : clamp(c.progress)), 0) / live.length);
}

/** How the stored progress is derived, in words, for "How this is counted". */
export function explainProgress(mode: ProgressMode, g: { startValue: number | null; currentValue: number | null; targetValue: number | null; unit: string | null }, childCount: number): string {
  const u = g.unit ? ` ${g.unit}` : "";
  if (mode === "metric") return `From ${g.startValue ?? "?"}${u} to a target of ${g.targetValue ?? "?"}${u}; now ${g.currentValue ?? "?"}${u}.`;
  if (mode === "rollup") return childCount ? `The average of its ${childCount} active ${childCount === 1 ? "child goal" : "child goals"} (done counts as 100%).` : "Rolls up from child goals once it has some.";
  return "Set by the owner in each update.";
}

export function progressFor(mode: ProgressMode, g: { startValue: number | null; currentValue: number | null; targetValue: number | null; progress: number }, children: RollupChild[]): number {
  if (mode === "metric") return metricProgress(g.startValue, g.currentValue, g.targetValue);
  if (mode === "rollup") return rollup(children) ?? g.progress;
  return round1(clamp(g.progress));
}

// ---------------------------------------------------------------------------------------------

const DAY = 86_400_000;
const dayNum = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / DAY;
const fromDayNum = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** Expected progress if the goal moved evenly from start to due date. Null without both dates. */
export function expectedProgress(startDate: string | null, dueDate: string | null, today: string): number | null {
  if (!startDate || !dueDate) return null;
  const total = dayNum(dueDate) - dayNum(startDate);
  if (total <= 0) return null;
  return round1(clamp(((dayNum(today) - dayNum(startDate)) / total) * 100));
}

export type RiskSignal = { level: "ok" | "at_risk" | "off_track"; reasons: string[] };

/**
 * At-risk rules. Signals are suggestions shown next to the owner's status; they never change it.
 * - past the due date and not done → off track
 * - 40+ points behind even pace → off track; 20+ points → at risk
 * - confidence 3 or less → at risk
 * - an update is more than 3 days overdue → at risk
 */
export function riskSignal(g: { status: GoalStatus; progress: number; confidence: number | null; startDate: string | null; dueDate: string | null; nextUpdateDue: string | null; archived: boolean }, today: string): RiskSignal {
  if (g.status === "done" || g.archived) return { level: "ok", reasons: [] };
  const reasons: string[] = [];
  let level: RiskSignal["level"] = "ok";
  const bump = (l: "at_risk" | "off_track", why: string) => {
    reasons.push(why);
    if (l === "off_track" || level === "ok") level = l;
  };
  if (g.dueDate && today > g.dueDate && g.progress < 100) bump("off_track", `Past its due date at ${Math.round(g.progress)}%.`);
  const expected = expectedProgress(g.startDate, g.dueDate, today);
  if (expected !== null && !(g.dueDate && today > g.dueDate)) {
    const gap = expected - g.progress;
    if (gap >= 40) bump("off_track", `${Math.round(gap)} points behind an even pace (expected about ${Math.round(expected)}%).`);
    else if (gap >= 20) bump("at_risk", `${Math.round(gap)} points behind an even pace (expected about ${Math.round(expected)}%).`);
  }
  if (g.confidence !== null && g.confidence <= 3) bump("at_risk", `Confidence is ${g.confidence} out of 10.`);
  if (g.nextUpdateDue && dayNum(today) - dayNum(g.nextUpdateDue) > 3) bump("at_risk", `The update due ${g.nextUpdateDue} hasn't been posted.`);
  return { level, reasons };
}

/** Next update date after `from` (a local date) for a cadence. Monthly keeps the day, capped at month end. */
export function nextUpdateDate(from: string, cadence: GoalCadence): string | null {
  if (cadence === "none") return null;
  if (cadence === "weekly") return fromDayNum(dayNum(from) + 7);
  if (cadence === "biweekly") return fromDayNum(dayNum(from) + 14);
  const y = Number(from.slice(0, 4));
  const m = Number(from.slice(5, 7)); // 1..12, next month index = m (0-based)
  const d = Number(from.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * Evidence gap note (private to the owner first): progress rose since the previous update but no
 * work was linked in that window. Null when there's nothing to say.
 */
export function evidenceGap(updates: { progress: number; publishedAt: Date }[], linkedWorkAt: Date[]): string | null {
  if (updates.length < 2) return null;
  const [latest, previous] = [...updates].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  const rise = latest.progress - previous.progress;
  if (rise < 10) return null;
  const inWindow = linkedWorkAt.some((t) => t > previous.publishedAt && t <= latest.publishedAt);
  if (inWindow) return null;
  return `Progress went from ${Math.round(previous.progress)}% to ${Math.round(latest.progress)}% with no linked work in between. Link the work that moved it, so the journal shows why.`;
}

// ---------------------------------------------------------------------------------------------
// Permissions

export type GoalViewer = { memberId: string; teamIds: Set<string>; isAdmin: boolean; canWrite: boolean; leadOf: Set<string> };
export type GoalAccess = { ownerMemberId: string; createdByMemberId: string | null; teamId: string | null; visibility: GoalVisibility; stakeholderTeamIds: string[]; contributorIds: string[] };

/** Private: owner and creator. Team: the goal's team and stakeholder teams. Workspace: everyone. */
export function canSeeGoal(v: GoalViewer, g: GoalAccess): boolean {
  if (g.ownerMemberId === v.memberId || g.createdByMemberId === v.memberId) return true;
  if (g.visibility === "workspace") return true;
  if (g.visibility === "team") return (g.teamId !== null && v.teamIds.has(g.teamId)) || g.stakeholderTeamIds.some((t) => v.teamIds.has(t)) || g.contributorIds.includes(v.memberId);
  return false;
}

/** Owner, creator, a lead of the goal's team, or an admin may edit, archive and add child goals. */
export function canManageGoal(v: GoalViewer, g: GoalAccess): boolean {
  if (!v.canWrite) return false;
  return g.ownerMemberId === v.memberId || g.createdByMemberId === v.memberId || v.isAdmin || (g.teamId !== null && v.leadOf.has(g.teamId));
}

/** Managers and contributors may post updates. */
export function canUpdateGoal(v: GoalViewer, g: GoalAccess): boolean {
  return canManageGoal(v, g) || (v.canWrite && g.contributorIds.includes(v.memberId) && canSeeGoal(v, g));
}

/** A child can't be seen by more people than its parent: its visibility is capped. */
export function capVisibility(child: GoalVisibility, parent: GoalVisibility): GoalVisibility {
  const rank: Record<GoalVisibility, number> = { private: 0, team: 1, workspace: 2 };
  return rank[child] > rank[parent] ? parent : child;
}

export function typeForDepth(depth: number, requested: "objective" | "key_result" | "goal"): "objective" | "key_result" | "goal" {
  if (depth === 0 && requested === "key_result") return "objective";
  return requested;
}

/** Ordered tree for display, depth-first, children sorted by title. */
export function buildGoalTree<T extends { id: string; parentId: string | null; title: string }>(rows: T[]): (T & { level: number })[] {
  const ids = new Set(rows.map((r) => r.id));
  const kids = new Map<string | null, T[]>();
  for (const r of rows) {
    const p = r.parentId && ids.has(r.parentId) ? r.parentId : null; // orphans (hidden parent) become roots
    kids.set(p, [...(kids.get(p) ?? []), r]);
  }
  const out: (T & { level: number })[] = [];
  const walk = (p: string | null, level: number) => {
    for (const r of (kids.get(p) ?? []).sort((a, b) => a.title.localeCompare(b.title))) {
      out.push({ ...r, level });
      if (level < 5) walk(r.id, level + 1);
    }
  };
  walk(null, 0);
  return out;
}
