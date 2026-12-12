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
