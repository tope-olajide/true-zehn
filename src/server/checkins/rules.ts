/** Pure check-in rules (FR-017 to FR-022, FR-096). Unit-tested; services call these. */

export type CheckinVisibility = "team" | "workspace";
export type CheckinStatus = "submitted" | "not_working" | "snoozed";

export type CheckinRecord = {
  id: string;
  memberId: string;
  teamId: string | null;
  checkinDate: string;
  status: CheckinStatus;
  snoozedUntil: Date | null;
  progress: string | null;
  plan: string | null;
  blockers: { text: string; waitingOnMemberId: string | null }[];
  learning: string | null;
  reflection: string | null;
  energy: number | null;
  visibility: CheckinVisibility;
  submittedAt: Date | null;
};

export type PublicCheckin = Omit<CheckinRecord, "reflection" | "energy"> & { reflection?: never; energy?: never };

/**
 * Removes private fields for anyone but the author (FR-021). Leads, admins and team AI context
 * all receive this form; there is no role that sees reflection or energy.
 */
export function forViewer(c: CheckinRecord, viewerMemberId: string): CheckinRecord | PublicCheckin {
  if (c.memberId === viewerMemberId) return c;
  const { reflection: _r, energy: _e, ...rest } = c;
  return rest;
}

export function canSeeCheckin(viewer: { memberId: string; teamIds: Set<string> }, c: Pick<CheckinRecord, "memberId" | "teamId" | "visibility">): boolean {
  if (c.memberId === viewer.memberId) return true;
  if (c.visibility === "workspace") return true;
  return c.teamId !== null && viewer.teamIds.has(c.teamId);
}

/** Splits a plan into items: one per line, bullets and numbering removed, at most 10. */
export function parsePlanLines(text: string | null): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((l) => l.length > 0)
    .map((l) => l.slice(0, 200))
    .slice(0, 10);
}

export type DayContext = { teamDays: number[]; holidays: Set<string>; leave: { startsOn: string; endsOn: string }[] };

function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T12:00:00Z`).getUTCDay();
}

/** Why a person isn't expected to check in on a date, or null when they are (FR-022, FR-096). */
export function skipReason(isoDate: string, ctx: DayContext): "not_scheduled" | "holiday" | "on_leave" | null {
  if (ctx.leave.some((l) => l.startsOn <= isoDate && isoDate <= l.endsOn)) return "on_leave";
  if (ctx.holidays.has(isoDate)) return "holiday";
  if (!ctx.teamDays.includes(weekdayOf(isoDate))) return "not_scheduled";
  return null;
}

export type DayState = "submitted" | "not_working" | "snoozed" | "late" | "due" | "on_leave" | "holiday" | "not_scheduled";

/** A person's check-in state for a date, given the team's due time in their local clock ("HH:MM"). */
export function dayState(c: Pick<CheckinRecord, "status" | "snoozedUntil"> | null, isoDate: string, ctx: DayContext, localNowHHMM: string, dueHHMM: string, now: Date): DayState {
  if (c?.status === "submitted") return "submitted";
  if (c?.status === "not_working") return "not_working";
  const skip = skipReason(isoDate, ctx);
  if (skip) return skip;
  if (c?.status === "snoozed" && c.snoozedUntil && c.snoozedUntil > now) return "snoozed";
  return localNowHHMM >= dueHHMM ? "late" : "due";
}

/** Submitted check-ins stay editable until the end of the author's day (FR-017). */
export function isEditable(c: Pick<CheckinRecord, "checkinDate">, todayIso: string): boolean {
  return c.checkinDate === todayIso;
}

export type RoutedBlocker = { key: string; title: string; body: string | null; assigneeMemberId: string | null };

/**
 * Blocker routing (FR-096): each blocker becomes a blocker activity, so it reaches the Morning
 * Brief of the person it waits on ("Your attention") and of the team. Keys are stable per
 * check-in and position, so edits update instead of duplicating.
 */
export function routeBlockers(checkinId: string, blockers: CheckinRecord["blockers"]): RoutedBlocker[] {
  return blockers
    .map((b) => ({ ...b, text: b.text.trim() }))
    .filter((b) => b.text.length > 0)
    .slice(0, 5)
    .map((b, i) => ({
      key: `checkin:${checkinId}:blocker:${i}`,
      title: b.text.length > 120 ? `${b.text.slice(0, 117)}…` : b.text,
      body: b.text.length > 120 ? b.text : null,
      assigneeMemberId: b.waitingOnMemberId,
    }));
}

/** Plan follow-up: how yesterday's open items resolve when today's check-in is submitted. */
export type FollowUp = { id: string; state: "done" | "carried" | "dropped" };
export function carriedTexts(previous: { id: string; text: string }[], followUps: FollowUp[]): { fromId: string; text: string }[] {
  const carry = new Set(followUps.filter((f) => f.state === "carried").map((f) => f.id));
  return previous.filter((p) => carry.has(p.id)).map((p) => ({ fromId: p.id, text: p.text }));
}

export const STATE_LABELS: Record<DayState, string> = {
  submitted: "Checked in",
  not_working: "Not working today",
  snoozed: "Snoozed",
  late: "Not yet (past due time)",
  due: "Not yet",
  on_leave: "On leave",
  holiday: "Holiday",
  not_scheduled: "No check-in scheduled",
};
