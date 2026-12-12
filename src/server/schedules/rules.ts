/**
 * Schedule maths (FR-013, FR-081): next run in a person's zone, DST-safe, 15-minute slots,
 * versioned events. Pure and function-safe.
 */
export type ScheduleSettings = { time: string; days: number[]; timeZone: string };

/** Local wall time → UTC instant. Nonexistent times (spring-forward gap) move forward by the gap. */
export function zonedTime(y: number, m: number, d: number, hh: number, mm: number, tz: string): Date {
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const offsetAt = (t: number) => {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(t));
    const g = (k: string) => Number(p.find((x) => x.type === k)?.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) - Math.floor(t / 60_000) * 60_000;
  };
  // Two passes settle the offset on either side of a transition.
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t);
  // If that wall time doesn't exist (spring-forward gap), the round trip misses it. Using the
  // pre-transition (smaller) offset lands the same distance past the gap, e.g. 02:30 → 03:30.
  const back = t + offsetAt(t);
  if (back !== wall) t = wall - Math.min(offsetAt(t - 3 * 3_600_000), offsetAt(t + 3 * 3_600_000));
  return new Date(t);
}

/** Snaps "HH:MM" to the 15-minute slot grid the scheduler runs on. */
export function snapToSlot(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const total = Math.round((h * 60 + m) / 15) * 15;
  const hh = Math.floor((total % 1440) / 60);
  return `${String(hh).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function localDate(now: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const g = (k: string) => Number(p.find((x) => x.type === k)?.value);
  return { y: g("year"), m: g("month"), d: g("day") };
}

/** Next run strictly after `after`, on one of `days` (0 = Sunday) at `time` in `timeZone`. Null if no days. */
export function nextRun(s: ScheduleSettings, after: Date): Date | null {
  if (!s.days.length) return null;
  const [hh, mm] = snapToSlot(s.time).split(":").map(Number);
  const start = localDate(after, s.timeZone);
  for (let i = 0; i <= 8; i++) {
    const probe = new Date(Date.UTC(start.y, start.m - 1, start.d + i, 12));
    if (!s.days.includes(probe.getUTCDay())) continue;
    const at = zonedTime(probe.getUTCFullYear(), probe.getUTCMonth() + 1, probe.getUTCDate(), hh, mm, s.timeZone);
    if (at > after) return at;
  }
  return null;
}

/** The local date (YYYY-MM-DD) a run belongs to, in the schedule's zone. */
export function runDate(at: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** An event is stale when its schedule changed (version bumped) or was turned off after it was sent. */
export function isStale(event: { version: number }, schedule: { version: number; enabled: boolean } | null): boolean {
  return !schedule || !schedule.enabled || event.version !== schedule.version;
}

/** Async Workloads delays have an upper bound; long waits hop in steps and re-check. */
export const MAX_HOP_MS = 6 * 24 * 3_600_000;
export function hopTarget(dueAt: number, now: number): number {
  return Math.min(dueAt, now + MAX_HOP_MS);
}
