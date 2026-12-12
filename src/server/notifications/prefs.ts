/** Notification preferences and delivery resolution (FR-080). Pure; function-safe. */
import type { NotificationPrefs } from "../db/schema/notifications";
import { CATEGORIES, CHANNELS, type Category, type Channel } from "./types";

export function defaultPrefs(): NotificationPrefs {
  const categories: NotificationPrefs["categories"] = {};
  for (const c of Object.keys(CATEGORIES) as Category[]) {
    categories[c] = { channels: { in_app: true, push: CATEGORIES[c].interrupt, email: false, teams: false, slack: false }, mode: "immediate" };
  }
  return { categories, quietHours: { enabled: false, start: "18:00", end: "08:00" }, workingDaysOnly: true, mutedTeams: [] };
}

/** Merges stored prefs over defaults so new categories and fields always have a value. */
export function withDefaults(p: Partial<NotificationPrefs> | null | undefined): NotificationPrefs {
  const d = defaultPrefs();
  if (!p) return d;
  const categories = { ...d.categories };
  for (const [k, v] of Object.entries(p.categories ?? {})) if (k in categories) categories[k] = { mode: v.mode ?? "immediate", channels: { ...categories[k].channels, ...v.channels } };
  return { categories, quietHours: { ...d.quietHours, ...(p.quietHours ?? {}) }, workingDaysOnly: p.workingDaysOnly ?? d.workingDaysOnly, mutedTeams: p.mutedTeams ?? [] };
}

export type DeliveryContext = {
  now: Date;
  localHHMM: string; // recipient's local time
  localWeekday: number; // 0 = Sunday
  workingDays: number[];
  focusUntil: Date | null;
  snoozedUntil: Date | null;
  configured: Record<Channel, boolean>; // channels set up on this instance and for this person
};

export type DeliveryPlan = {
  /** Store in the notification centre at all? False when the category or team is muted. */
  inApp: boolean;
  /** Why it should arrive without interrupting (no toast, no push), if it should. */
  quiet: string | null;
  channels: { channel: Exclude<Channel, "in_app">; status: "queued" | "digest" | "suppressed"; reason: string | null }[];
};

function inQuietHours(hhmm: string, q: NotificationPrefs["quietHours"]): boolean {
  if (!q.enabled || q.start === q.end) return false;
  return q.start < q.end ? hhmm >= q.start && hhmm < q.end : hhmm >= q.start || hhmm < q.end;
}

/**
 * Decides, per channel, whether a notification interrupts now, waits for the digest, or is
 * suppressed (and why). In-app notifications are always kept unless muted; quiet hours, focus
 * mode, snooze and non-working days only stop interruptions.
 */
export function resolveDelivery(category: Category, teamId: string | null, prefs: NotificationPrefs, ctx: DeliveryContext): DeliveryPlan {
  const cat = prefs.categories[category];
  const muted = Boolean(teamId && prefs.mutedTeams.includes(teamId));
  if (!cat || !cat.channels.in_app || muted) {
    // Turning off in-app turns the category off; muting a team silences it everywhere.
    return { inApp: false, quiet: null, channels: [] };
  }
  const holds: string[] = [];
  if (ctx.snoozedUntil && ctx.snoozedUntil > ctx.now) holds.push("snoozed");
  if (ctx.focusUntil && ctx.focusUntil > ctx.now) holds.push("focus mode");
  if (inQuietHours(ctx.localHHMM, prefs.quietHours)) holds.push("quiet hours");
  if (prefs.workingDaysOnly && !ctx.workingDays.includes(ctx.localWeekday)) holds.push("not a working day");
  const quiet = holds.length ? holds.join(", ") : null;
  const channels: DeliveryPlan["channels"] = [];
  for (const ch of CHANNELS) {
    if (ch === "in_app" || !cat.channels[ch]) continue;
    if (!ctx.configured[ch]) channels.push({ channel: ch, status: "suppressed", reason: "Channel not configured" });
    else if (cat.mode === "digest") channels.push({ channel: ch, status: "digest", reason: null });
    else if (quiet) channels.push({ channel: ch, status: "digest", reason: `Held: ${quiet}` });
    else channels.push({ channel: ch, status: "queued", reason: null });
  }
  return { inApp: true, quiet, channels };
}
