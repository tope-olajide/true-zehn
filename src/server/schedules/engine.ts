import "server-only";
import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, notInArray, or } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  briefs,
  checkins,
  holidays,
  leavePeriods,
  notifications,
  scheduleRuns,
  schedules,
  teamMembers,
  teams,
  user,
  workspaceMembers,
  workspaceRoutineDefaults,
  workspaces,
  type RoutineDefaults,
  type ScheduleKind,
} from "@/server/db/schema";
import { generateBrief, getSavedBrief } from "@/server/brief/service";
import { dayState } from "@/server/checkins/rules";
import { notify } from "@/server/notifications/emit";
import { retryStragglers, sendDigests } from "@/server/channels/deliver";
import { goalUpdateReminders } from "@/server/goals/service";
import { requeueMissedStanding } from "@/server/standing/service";
import { weeklyRecapFor } from "@/server/recaps/service";
import { dailyWork, sendConnectorEvent } from "@/server/connectors/engine";
import { applyRetention } from "@/server/governance/service";
import { getDeployContext } from "@/server/platform/context";
import { toActor, type Actor } from "@/server/workspaces/service";
import { hopTarget, isStale, nextRun, runDate, snapToSlot } from "./rules";

export const DEFAULT_ROUTINE: RoutineDefaults = { briefTime: "08:30", briefDays: [1, 2, 3, 4, 5], planningTime: "09:00" };
const NUDGE_AFTER_MS = 3 * 3_600_000;

type Schedule = typeof schedules.$inferSelect;

async function send(name: "truezehn.schedule.tick" | "truezehn.schedule.nudge", data: Record<string, unknown>, dueAt: number) {
  await new AsyncWorkloadsClient().send(name, { data: { ...data, dueAt, context: getDeployContext() }, delayUntil: hopTarget(dueAt, Date.now()) });
}

/** Computes the next slot, stores it, and books one delayed event for it (no polling). */
export async function queue(s: Schedule): Promise<Date | null> {
  const next = s.enabled ? nextRun({ time: s.time, days: s.days, timeZone: s.timeZone }, new Date()) : null;
  await getDb().update(schedules).set({ nextRunAt: next }).where(eq(schedules.id, s.id));
  if (next) await send("truezehn.schedule.tick", { scheduleId: s.id, version: s.version }, next.getTime());
  return next;
}

export async function routineDefaults(workspaceId: string): Promise<RoutineDefaults> {
  const [r] = await getDb().select({ d: workspaceRoutineDefaults.defaults }).from(workspaceRoutineDefaults).where(eq(workspaceRoutineDefaults.workspaceId, workspaceId)).limit(1);
  return { ...DEFAULT_ROUTINE, ...(r?.d ?? {}) };
}

async function memberContext(memberId: string) {
  const [m] = await getDb()
    .select({ memberId: workspaceMembers.id, workspaceId: workspaceMembers.workspaceId, userId: workspaceMembers.userId, role: workspaceMembers.role, status: workspaceMembers.status, tz: workspaceMembers.timezone, hours: workspaceMembers.workingHours, wsZone: workspaces.timezone, weekStart: workspaces.weekStart, slug: workspaces.slug, dateFormat: workspaces.dateFormat })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.id, memberId))
    .limit(1);
  return m ?? null;
}

/** The person's first team's check-in schedule, or weekdays at 10:00. */
async function checkinSchedule(memberId: string) {
  const [t] = await getDb()
    .select({ days: teams.checkinDays, time: teams.checkinDueTime })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.memberId, memberId))
    .orderBy(teams.name)
    .limit(1);
  return t ?? { days: [1, 2, 3, 4, 5], time: "10:00" };
}

/** Creates any missing routine schedules for a member (from workspace defaults) and queues them. */
export async function ensureSchedules(memberId: string): Promise<void> {
  const db = getDb();
  const m = await memberContext(memberId);
  if (!m) return;
  const existing = await db.select({ kind: schedules.kind }).from(schedules).where(eq(schedules.memberId, memberId));
  const have = new Set(existing.map((e) => e.kind));
  const d = await routineDefaults(m.workspaceId);
  const tz = m.tz ?? m.wsZone;
  const ci = await checkinSchedule(memberId);
  const wanted: { kind: ScheduleKind; time: string; days: number[]; enabled?: number }[] = [
    { kind: "brief", time: d.briefTime, days: d.briefDays },
    { kind: "checkin_reminder", time: ci.time, days: ci.days },
    { kind: "weekly_planning", time: d.planningTime, days: [m.weekStart] },
    // Off until the person turns it on: each recap is an AI call.
    { kind: "weekly_recap", time: "16:00", days: [(m.weekStart + 4) % 7], enabled: 0 },
  ];
  for (const w of wanted.filter((x) => !have.has(x.kind))) {
    const [row] = await db
      .insert(schedules)
      .values({ workspaceId: m.workspaceId, memberId, kind: w.kind, time: snapToSlot(w.time), days: w.days, timeZone: tz, enabled: w.enabled ?? 1 })
      .onConflictDoNothing({ target: [schedules.memberId, schedules.kind] })
      .returning();
    if (row) await queue(row);
  }
}

export async function mySchedules(actor: Actor) {
  await ensureSchedules(actor.memberId);
  const db = getDb();
  const rows = await db.select().from(schedules).where(eq(schedules.memberId, actor.memberId));
  const runs = rows.length
    ? await db
        .select({ id: scheduleRuns.id, scheduleId: scheduleRuns.scheduleId, slotAt: scheduleRuns.slotAt, status: scheduleRuns.status, detail: scheduleRuns.detail })
        .from(scheduleRuns)
        .where(inArray(scheduleRuns.scheduleId, rows.map((r) => r.id)))
        .orderBy(desc(scheduleRuns.slotAt))
        .limit(20)
    : [];
  return { schedules: rows, runs };
}

/** Saves a personal choice (marks it personal so workspace defaults never overwrite it). */
export async function saveSchedule(actor: Actor, kind: ScheduleKind, input: { time: string; days: number[]; enabled: boolean; timeZone?: string }): Promise<Date | null> {
  await ensureSchedules(actor.memberId);
  const db = getDb();
  const [cur] = await db.select().from(schedules).where(and(eq(schedules.memberId, actor.memberId), eq(schedules.kind, kind))).limit(1);
  if (!cur) return null;
  const [row] = await db
    .update(schedules)
    .set({ time: snapToSlot(input.time), days: [...new Set(input.days)].sort(), enabled: input.enabled ? 1 : 0, timeZone: input.timeZone ?? cur.timeZone, source: "personal", version: cur.version + 1, updatedAt: new Date() })
    .where(eq(schedules.id, cur.id))
    .returning();
  return queue({ ...row, enabled: row.enabled });
}

/** Workspace defaults update only rows nobody has personalised (FR-081). */
export async function saveRoutineDefaults(actor: Actor, d: RoutineDefaults): Promise<number> {
  const db = getDb();
  await db.insert(workspaceRoutineDefaults).values({ workspaceId: actor.workspaceId, defaults: d }).onConflictDoUpdate({ target: workspaceRoutineDefaults.workspaceId, set: { defaults: d, updatedAt: new Date() } });
  const rows = await db.select().from(schedules).where(and(eq(schedules.workspaceId, actor.workspaceId), eq(schedules.kind, "brief"), eq(schedules.source, "default")));
  for (const r of rows) {
    const [u] = await db.update(schedules).set({ time: snapToSlot(d.briefTime), days: d.briefDays, version: r.version + 1, updatedAt: new Date() }).where(eq(schedules.id, r.id)).returning();
    await queue(u);
  }
  return rows.length;
}

/** Keeps default check-in reminders in step with a team's schedule. */
export async function syncTeamReminders(teamId: string): Promise<void> {
  const db = getDb();
  const members = await db.select({ id: teamMembers.memberId }).from(teamMembers).where(eq(teamMembers.teamId, teamId));
  for (const m of members) {
    const ci = await checkinSchedule(m.id);
    const [cur] = await db.select().from(schedules).where(and(eq(schedules.memberId, m.id), eq(schedules.kind, "checkin_reminder"), eq(schedules.source, "default"))).limit(1);
    if (!cur) continue;
    const [u] = await db.update(schedules).set({ time: snapToSlot(ci.time), days: ci.days, version: cur.version + 1, updatedAt: new Date() }).where(eq(schedules.id, cur.id)).returning();
    await queue(u);
  }
}

async function onLeaveOrHoliday(workspaceId: string, memberId: string, date: string): Promise<string | null> {
  const db = getDb();
  const [[leave], [hol]] = await Promise.all([
    db.select({ id: leavePeriods.id }).from(leavePeriods).where(and(eq(leavePeriods.memberId, memberId), lte(leavePeriods.startsOn, date), gte(leavePeriods.endsOn, date))).limit(1),
    db.select({ name: holidays.name }).from(holidays).where(and(eq(holidays.workspaceId, workspaceId), eq(holidays.holidayDate, date))).limit(1),
  ]);
  return leave ? "On leave" : hol ? `Holiday (${hol.name})` : null;
}

export type RunResult = { status: "sent" | "skipped" | "stale" | "duplicate" | "error"; detail?: string };

/** Runs one schedule slot. Stale versions are dropped; a slot runs at most once; the next slot is queued. */
export async function runSlot(input: { scheduleId: string; version: number; dueAt: number }): Promise<RunResult> {
  const db = getDb();
  const [s] = await db.select().from(schedules).where(eq(schedules.id, input.scheduleId)).limit(1);
  if (isStale({ version: input.version }, s ? { version: s.version, enabled: Boolean(s.enabled) } : null)) return { status: "stale" };
  const slotAt = new Date(input.dueAt);
  const [run] = await db.insert(scheduleRuns).values({ scheduleId: s.id, slotAt, version: s.version }).onConflictDoNothing({ target: [scheduleRuns.scheduleId, scheduleRuns.slotAt] }).returning({ id: scheduleRuns.id });
  if (!run) return { status: "duplicate" };
  let result: RunResult;
  try {
    result = await execute(s, slotAt);
  } catch (e) {
    result = { status: "error", detail: e instanceof Error ? e.message.slice(0, 200) : "failed" };
  }
  await db.update(scheduleRuns).set({ status: result.status === "sent" ? "sent" : result.status === "error" ? "error" : "skipped", detail: result.detail ?? null }).where(eq(scheduleRuns.id, run.id));
  await db.update(schedules).set({ lastRunAt: new Date() }).where(eq(schedules.id, s.id));
  await queue(s);
  return result;
}

async function execute(s: Schedule, slotAt: Date): Promise<RunResult> {
  const db = getDb();
  const m = await memberContext(s.memberId);
  if (!m) return { status: "skipped", detail: "Member not found" };
  const [u] = await db.select({ name: user.name, disabledAt: user.disabledAt, instanceRole: user.instanceRole, memberType: user.memberType }).from(user).where(eq(user.id, m.userId)).limit(1);
  // FR-088: disabled people and agents never get deliveries.
  if (m.status !== "active" || !u || u.disabledAt || u.memberType !== "human") return { status: "skipped", detail: "Account disabled or not a person" };
  const date = runDate(slotAt, s.timeZone);
  const away = await onLeaveOrHoliday(m.workspaceId, m.memberId, date);
  if (away) return { status: "skipped", detail: away };

  if (s.kind === "brief") {
    const actor: Actor = toActor({ id: m.workspaceId, slug: m.slug, role: m.role, memberId: m.memberId } as never, m.userId);
    const r = await generateBrief(actor, { id: m.userId, name: u.name, isOwner: u.instanceRole === "owner" }, { timezone: m.wsZone, dateFormat: m.dateFormat }, "me");
    const brief = await briefLines(actor, date);
    await notify({ workspaceId: m.workspaceId, recipients: [m.memberId], type: "brief.ready", title: "Your Morning Brief is ready", body: brief.headline ?? (r.status === "generated" ? "Written for you this morning." : r.message ?? null), lines: brief.lines, path: "/today", dedupeKey: `brief-ready:${date}` });
    await send("truezehn.schedule.nudge", { memberId: m.memberId, date }, slotAt.getTime() + NUDGE_AFTER_MS);
    return { status: "sent", detail: r.status === "generated" ? "AI brief" : (r.message ?? "Rules-based brief") };
  }
  if (s.kind === "checkin_reminder") {
    const [c] = await db.select({ status: checkins.status, snoozedUntil: checkins.snoozedUntil }).from(checkins).where(and(eq(checkins.memberId, m.memberId), eq(checkins.checkinDate, date))).limit(1);
    const state = dayState(c ?? null, date, { teamDays: s.days, holidays: new Set(), leave: [] }, "23:59", "00:00", new Date());
    if (state !== "late") return { status: "skipped", detail: state === "submitted" ? "Already checked in" : state === "not_working" ? "Not working today" : state === "snoozed" ? "Snoozed" : "Not scheduled" };
    await notify({ workspaceId: m.workspaceId, recipients: [m.memberId], type: "checkin.due", title: "Time to check in", body: "Share progress, today's plan and anything blocking you.", path: "/check-ins", dedupeKey: `checkin-due:${date}` });
    return { status: "sent" };
  }
  if (s.kind === "weekly_recap") {
    const actor: Actor = toActor({ id: m.workspaceId, slug: m.slug, role: m.role, memberId: m.memberId } as never, m.userId);
    const r = await weeklyRecapFor(actor, { id: m.userId, isOwner: u.instanceRole === "owner" }, date, m.weekStart);
    return { status: r.status === "ready" ? "sent" : "skipped", detail: r.status === "ready" ? "Weekly recap" : "Not enough happened this week" };
  }
  await notify({ workspaceId: m.workspaceId, recipients: [m.memberId], type: "weekly.planning", title: "Plan your week", body: "Set your focus for the week ahead.", path: "/today", dedupeKey: `weekly:${date}` });
  return { status: "sent" };
}

/** The not-viewed reminder: only if the brief still hasn't been opened or marked done. */
export async function runNudge(input: { memberId: string; date: string }): Promise<RunResult> {
  const db = getDb();
  const m = await memberContext(input.memberId);
  if (!m || m.status !== "active") return { status: "skipped" };
  const [b] = await db.select({ viewedAt: briefs.viewedAt, doneAt: briefs.doneAt }).from(briefs).where(and(eq(briefs.memberId, input.memberId), eq(briefs.scopeKey, "me"), eq(briefs.briefDate, input.date))).limit(1);
  if (!b || b.viewedAt || b.doneAt) return { status: "skipped", detail: "Already read" };
  await notify({ workspaceId: m.workspaceId, recipients: [m.memberId], type: "brief.not_viewed", title: "Your Morning Brief is waiting", body: "Catch up in 60 seconds.", path: "/today", dedupeKey: `brief-nudge:${input.date}` });
  return { status: "sent" };
}

/** Sends a brief now, outside the schedule (Settings → Morning routine → Send me a test brief). */
export async function testBrief(actor: Actor, userInfo: { id: string; name: string; isOwner: boolean }, ws: { timezone: string; dateFormat: string }) {
  const r = await generateBrief(actor, userInfo, ws, "me");
  const brief = await briefLines(actor, runDate(new Date(), ws.timezone));
  await notify({ workspaceId: actor.workspaceId, recipients: [actor.memberId], type: "brief.ready", title: "Test: your Morning Brief is ready", body: brief.headline ?? r.message ?? null, lines: brief.lines, path: "/today", dedupeKey: `brief-test:${Date.now()}` });
  return r;
}

/** FR-015: the brief itself (headline and key points) travels with the email, Slack or Teams message. */
async function briefLines(actor: Actor, date: string): Promise<{ headline: string | null; lines: string[] }> {
  const saved = await getSavedBrief(actor, "me", date).catch(() => null);
  return { headline: saved?.headline ?? null, lines: (saved?.keyPoints ?? []).map((k) => k.text).slice(0, 3) };
}

/** maintenance.daily: create missing routines, requeue missed slots, trim old data. */
export async function maintenance(): Promise<Record<string, number>> {
  const db = getDb();
  const people = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(schedules, and(eq(schedules.memberId, workspaceMembers.id), eq(schedules.kind, "brief")))
    .where(and(eq(workspaceMembers.status, "active"), eq(user.memberType, "human"), isNull(schedules.id)))
    .limit(200);
  for (const p of people) await ensureSchedules(p.id);
  const missed = await db.select().from(schedules).where(and(eq(schedules.enabled, 1), or(isNull(schedules.nextRunAt), lt(schedules.nextRunAt, new Date(Date.now() - 15 * 60_000))))).limit(500);
  for (const s of missed) await queue(s);
  const oldNotes = await db.delete(notifications).where(and(isNotNull(notifications.readAt), lt(notifications.createdAt, new Date(Date.now() - 90 * 86_400_000)))).returning({ id: notifications.id });
  const oldRuns = await db.delete(scheduleRuns).where(and(lt(scheduleRuns.createdAt, new Date(Date.now() - 30 * 86_400_000)), notInArray(scheduleRuns.status, ["running"]))).returning({ id: scheduleRuns.id });
  // Goal reminders go first so today's digests include them.
  const goalReminders = await goalUpdateReminders();
  const standingRequeued = await requeueMissedStanding();
  const [digests, retried] = [await sendDigests(), await retryStragglers()];
  // Connectors: one event per connection (daily incremental sync, webhook refresh before expiry).
  let connectorJobs = 0;
  for (const w of await dailyWork().catch(() => [])) {
    if (w.incremental) await sendConnectorEvent("truezehn.connector.backfill", { provider: w.provider, connectionId: w.connectionId, kind: "manual", incremental: true }).then(() => connectorJobs++).catch(() => null);
    if (w.upkeep) await sendConnectorEvent("truezehn.connector.upkeep", { provider: w.provider, connectionId: w.connectionId }).then(() => connectorJobs++).catch(() => null);
  }
  const retentionRemoved = await applyRetention().catch(() => 0);
  return { created: people.length, requeued: missed.length, trimmedNotifications: oldNotes.length, trimmedRuns: oldRuns.length, goalReminders, standingRequeued, digests, retried, connectorJobs, retentionRemoved };
}
