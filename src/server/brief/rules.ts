/**
 * Morning Brief rules (deterministic, no AI). Pure so ranking and visibility are unit-tested.
 * Principles: evidence for every item, team-level pulse only (no per-person rankings), few sections.
 */
import { zonedDate, zonedMidnight } from "@/lib/time";

export type Visibility = "private" | "team" | "workspace";
export type Kind = "shipped" | "progress" | "decision" | "blocker" | "plan" | "action";

export type BriefActivity = {
  id: string;
  kind: Kind;
  title: string;
  actorMemberId: string;
  actorName: string;
  teamId: string | null;
  teamName: string | null;
  projectName: string | null;
  visibility: Visibility;
  assigneeMemberId: string | null;
  dueOn: string | null; // YYYY-MM-DD
  resolvedAt: Date | null;
  occurredAt: Date;
  source: string;
};

export type Viewer = { memberId: string; teamIds: Set<string> };

/** Who may see an activity: private = its author; team = author and team members; workspace = everyone. */
export function canSeeActivity(viewer: Viewer, a: Pick<BriefActivity, "actorMemberId" | "visibility" | "teamId">): boolean {
  if (a.actorMemberId === viewer.memberId) return true;
  if (a.visibility === "workspace") return true;
  if (a.visibility === "team") return a.teamId !== null && viewer.teamIds.has(a.teamId);
  return false;
}

/**
 * "What moved" covers everything since the start of the person's previous working day, in their
 * zone. On a Monday with Mon–Fri hours that's Friday 00:00, so weekend work and Friday both show.
 */
export function movedWindowStart(now: Date, tz: string, workingDays: number[]): Date {
  const days = workingDays.length ? workingDays : [0, 1, 2, 3, 4, 5, 6];
  const today = zonedDate(now, tz);
  for (let back = 1; back <= 7; back++) {
    const probe = new Date(Date.UTC(today.y, today.m - 1, today.d - back));
    if (days.includes(probe.getUTCDay())) return zonedMidnight(probe.getUTCFullYear(), probe.getUTCMonth() + 1, probe.getUTCDate(), tz);
  }
  return zonedMidnight(today.y, today.m, today.d - 1, tz);
}

export type BriefItem = { activity: BriefActivity; reason: string; score: number; reviewed: boolean };

export type BriefInput = {
  now: Date;
  viewer: Viewer;
  windowStart: Date;
  activities: BriefActivity[];
  states: Map<string, "reviewed" | "dismissed">;
  myTeams: { id: string; name: string }[];
};

export type TeamPulse = { teamId: string; teamName: string; shipped: number; openBlockers: number; activePeople: number };

export type Brief = {
  headline: string;
  keyPoints: string[];
  attention: BriefItem[];
  moved: BriefItem[];
  next: BriefItem[];
  actions: BriefItem[];
  pulse: TeamPulse[];
};

const HOUR = 3_600_000;

/** Newer items get up to 10 extra points, fading over 48 hours. */
function freshness(now: Date, at: Date): number {
  const hours = Math.max(0, (now.getTime() - at.getTime()) / HOUR);
  return Math.max(0, 10 - (hours / 48) * 10);
}

function byScore(a: BriefItem, b: BriefItem): number {
  if (a.reviewed !== b.reviewed) return a.reviewed ? 1 : -1;
  return b.score - a.score || b.activity.occurredAt.getTime() - a.activity.occurredAt.getTime();
}

const movedWeight: Partial<Record<Kind, number>> = { shipped: 30, decision: 25, progress: 10 };
const movedLabel: Partial<Record<Kind, string>> = { shipped: "Shipped", decision: "A decision", progress: "Progress" };

function today(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function buildBrief(input: BriefInput): Brief {
  const { now, viewer, windowStart, states } = input;
  const me = viewer.memberId;
  const visible = input.activities.filter((a) => canSeeActivity(viewer, a) && states.get(a.id) !== "dismissed");
  const item = (a: BriefActivity, reason: string, score: number): BriefItem => ({ activity: a, reason, score, reviewed: states.get(a.id) === "reviewed" });
  const inMyTeam = (a: BriefActivity) => a.teamId !== null && viewer.teamIds.has(a.teamId);
  const ago = (a: BriefActivity) => freshness(now, a.occurredAt);

  // Your attention: open blockers waiting on me first, then open blockers in my teams.
  const attention: BriefItem[] = [];
  for (const a of visible) {
    if (a.kind !== "blocker" || a.resolvedAt) continue;
    if (a.assigneeMemberId === me && a.actorMemberId !== me) attention.push(item(a, `${a.actorName} is waiting on you.`, 100 + ago(a)));
    else if (inMyTeam(a) && a.actorMemberId !== me) attention.push(item(a, `Open blocker in ${a.teamName ?? "your team"}. Nobody has resolved it yet.`, 60 + ago(a)));
    else if (a.actorMemberId === me) attention.push(item(a, "Your blocker is still open.", 40 + ago(a)));
  }

  // What moved: shipped, decisions, progress since the window start. Teammates' work ranks above the rest.
  const moved: BriefItem[] = [];
  for (const a of visible) {
    const w = movedWeight[a.kind];
    if (w === undefined || a.occurredAt < windowStart) continue;
    const mine = a.actorMemberId === me;
    const team = inMyTeam(a);
    const where = team ? ` in ${a.teamName}` : a.projectName ? ` on ${a.projectName}` : "";
    const who = mine ? "You logged this" : `${movedLabel[a.kind]} by ${a.actorName}${where}`;
    // Team bonus (15) is below the shipped–progress gap (20): anything shipped outranks routine progress.
    moved.push(item(a, `${who} since your last working day.`, w + (team && !mine ? 15 : 0) + ago(a)));
  }

  // What's next: teammates' plans since the window start.
  const next: BriefItem[] = visible
    .filter((a) => a.kind === "plan" && a.actorMemberId !== me && a.occurredAt >= windowStart)
    .map((a) => item(a, `${a.actorName}'s plan${a.teamName ? ` for ${a.teamName}` : ""}.`, (inMyTeam(a) ? 20 : 0) + ago(a)));

  // Action items: open actions I own (assigned to me, or mine with no assignee). Overdue first, then by due date.
  const todayStr = today(now);
  const actions: BriefItem[] = visible
    .filter((a) => a.kind === "action" && !a.resolvedAt && (a.assigneeMemberId === me || (a.assigneeMemberId === null && a.actorMemberId === me)))
    .map((a) => {
      const overdue = a.dueOn !== null && a.dueOn < todayStr;
      const dueToday = a.dueOn === todayStr;
      const from = a.actorMemberId === me ? "" : ` Assigned by ${a.actorName}.`;
      const reason = overdue ? `Overdue since ${a.dueOn}.${from}` : dueToday ? `Due today.${from}` : a.dueOn ? `Due ${a.dueOn}.${from}` : `No due date.${from}`;
      const daysUntil = a.dueOn ? (Date.parse(a.dueOn) - Date.parse(todayStr)) / 86_400_000 : 30;
      return item(a, reason.trim(), 100 - Math.min(60, Math.max(-40, daysUntil)));
    });

  // Team pulse: team-level counts over the last 7 days. Never per person.
  const weekAgo = new Date(now.getTime() - 7 * 24 * HOUR);
  const pulse: TeamPulse[] = input.myTeams.map((t) => {
    const teamItems = visible.filter((a) => a.teamId === t.id);
    return {
      teamId: t.id,
      teamName: t.name,
      shipped: teamItems.filter((a) => a.kind === "shipped" && a.occurredAt >= weekAgo).length,
      openBlockers: teamItems.filter((a) => a.kind === "blocker" && !a.resolvedAt).length,
      activePeople: new Set(teamItems.filter((a) => a.occurredAt >= weekAgo).map((a) => a.actorMemberId)).size,
    };
  });

  attention.sort(byScore);
  moved.sort(byScore);
  next.sort(byScore);
  actions.sort(byScore);
  const { headline, keyPoints } = summarize({ attention, moved, next, actions });
  return { headline, keyPoints, attention, moved, next, actions, pulse };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Headline and three key points, written from counts and top items only (nothing invented). */
export function summarize(s: Pick<Brief, "attention" | "moved" | "next" | "actions">): { headline: string; keyPoints: string[] } {
  const waiting = s.attention.filter((i) => i.score >= 100).length;
  const shipped = s.moved.filter((i) => i.activity.kind === "shipped").length;
  let headline: string;
  if (waiting) headline = `${plural(waiting, "person is", "people are")} waiting on you.`;
  else if (shipped) headline = `${plural(shipped, "thing")} shipped since your last working day.`;
  else if (s.moved.length) headline = `${plural(s.moved.length, "update")} since your last working day.`;
  else if (s.actions.length) headline = `${plural(s.actions.length, "action item")} on your list.`;
  else headline = "A quiet start. Nothing needs you yet.";

  const points: string[] = [];
  if (s.attention[0]) points.push(`Needs you: ${s.attention[0].activity.title}`);
  if (s.moved[0]) points.push(`Moved: ${s.moved[0].activity.title}`);
  if (s.actions[0]) points.push(`Next action: ${s.actions[0].activity.title}`);
  if (points.length < 3 && s.next[0]) points.push(`Planned: ${s.next[0].activity.title} (${s.next[0].activity.actorName})`);
  if (points.length < 3 && s.moved[1]) points.push(`Also moved: ${s.moved[1].activity.title}`);
  return { headline, keyPoints: points.slice(0, 3) };
}

/**
 * Team brief (FR-012): the same sections for one team, from the reader's point of view, so
 * visibility still applies. Nothing personal: no "waiting on you", no personal action list.
 */
export function buildTeamBrief(input: BriefInput & { teamId: string; teamName: string }): Brief {
  const { now, viewer, windowStart, states, teamId } = input;
  const visible = input.activities.filter((a) => a.teamId === teamId && canSeeActivity(viewer, a) && states.get(a.id) !== "dismissed");
  const item = (a: BriefActivity, reason: string, score: number): BriefItem => ({ activity: a, reason, score, reviewed: states.get(a.id) === "reviewed" });
  const ago = (a: BriefActivity) => freshness(now, a.occurredAt);
  const attention = visible
    .filter((a) => a.kind === "blocker" && !a.resolvedAt)
    .map((a) => item(a, `Open blocker in ${input.teamName}${a.assigneeMemberId ? ", waiting on someone" : ""}.`, 60 + ago(a)));
  const moved = visible
    .filter((a) => movedWeight[a.kind] !== undefined && a.occurredAt >= windowStart)
    .map((a) => item(a, `${movedLabel[a.kind]} by ${a.actorName} in ${input.teamName}.`, (movedWeight[a.kind] ?? 0) + ago(a)));
  const next = visible.filter((a) => a.kind === "plan" && a.occurredAt >= windowStart).map((a) => item(a, `${a.actorName}'s plan for ${input.teamName}.`, ago(a)));
  const actions = visible.filter((a) => a.kind === "action" && !a.resolvedAt).map((a) => item(a, `Open action item in ${input.teamName}.`, 50 + ago(a)));
  const full = buildBrief({ ...input, activities: visible, myTeams: [{ id: teamId, name: input.teamName }] });
  [attention, moved, next, actions].forEach((l) => l.sort(byScore));
  const { headline, keyPoints } = summarize({ attention, moved, next, actions });
  return { headline: headline.replace("waiting on you", "waiting"), keyPoints, attention, moved, next, actions, pulse: full.pulse };
}

/**
 * Since you were away (FR-095): if two or more of the reader's working days passed without opening
 * a brief, return the date (YYYY-MM-DD) the catch-up should start from; otherwise null.
 */
export function awayStart(lastViewedOn: string | null, today: string, workingDays: number[]): string | null {
  if (!lastViewedOn || lastViewedOn >= today) return null;
  const days = workingDays.length ? workingDays : [1, 2, 3, 4, 5];
  let missed = 0;
  const d = new Date(`${lastViewedOn}T12:00:00Z`);
  for (;;) {
    d.setUTCDate(d.getUTCDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    if (iso >= today) break;
    if (days.includes(d.getUTCDay())) missed++;
  }
  if (missed < 2) return null;
  const start = new Date(`${lastViewedOn}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 1);
  return start.toISOString().slice(0, 10);
}
