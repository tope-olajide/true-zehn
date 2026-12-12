/** Time helpers shared by server and client. */

export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** "HH:MM" 24-hour. */
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Current local time in a zone, e.g. "09:41". */
export function localTime(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
}

/** Whether `now` falls inside working hours in the given zone. */
export function isWorkingNow(hours: { start: string; end: string; days: number[] }, tz: string, now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const hm = `${get("hour").replace("24", "00")}:${get("minute")}`;
  if (!hours.days.includes(day)) return false;
  return hours.start <= hours.end ? hm >= hours.start && hm < hours.end : hm >= hours.start || hm < hours.end;
}

/** Calendar date (y, m 1-12, d) and weekday (0 = Sunday) of `now` in a zone. */
export function zonedDate(now: Date, tz: string): { y: number; m: number; d: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", weekday: "short" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { y: Number(get("year")), m: Number(get("month")), d: Number(get("day")), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")) };
}

/** The UTC instant of local midnight on y-m-d in a zone (DST-safe: corrects with the zone's offset at that time). */
export function zonedMidnight(y: number, m: number, d: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d);
  const offsetAt = (t: number) => {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(t));
    const g = (k: string) => Number(p.find((x) => x.type === k)?.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - t;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

export type DateFormatKey = "medium" | "iso" | "dmy" | "mdy";

/**
 * Formats a date in the workspace's date format and time zone. Locale and zone are fixed, so the
 * server and browser render identical text (no hydration mismatch).
 */
export function formatDate(d: Date | string, format: string, timeZone: string, { withTime = false } = {}): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: format === "medium" ? "short" : "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const [y, m, day] = [get("year"), get("month"), get("day")];
  const dayNum = String(Number(day));
  const base =
    format === "iso" ? `${y}-${m}-${day}` : format === "dmy" ? `${day}/${m}/${y}` : format === "mdy" ? `${m}/${day}/${y}` : `${m} ${dayNum}, ${y}`;
  return withTime ? `${base} ${get("hour").replace("24", "00")}:${get("minute")}` : base;
}
