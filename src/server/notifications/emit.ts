/**
 * Creates notifications (FR-066, FR-078, FR-086). Function-safe (relative imports), so background
 * paths (agents, GitHub) can notify too. Recipients must be able to see the subject: a
 * notification never reveals more than its record would.
 */
import { and, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "../db";
import { notificationDeliveries, notifications, notificationSettings, teamMembers, user, workspaceMembers, workspaces } from "../db/schema";
import { pushReady, pushToUser } from "../push/send";
import { channelReadiness, deliverQueued, EXTERNAL, postToWorkspaceChannels } from "../channels/deliver";
import { resolveDelivery, withDefaults } from "./prefs";
import { typeInfo, type Channel, type NotificationTypeId } from "./types";

export type Subject = { visibility: "private" | "team" | "workspace"; teamId: string | null; actorMemberId: string };

export type NotifyInput = {
  workspaceId: string;
  recipients: string[]; // member ids
  type: NotificationTypeId;
  title: string;
  body?: string | null;
  path: string; // path inside the workspace, e.g. "/activity/<id>"
  actorMemberId?: string | null;
  teamId?: string | null;
  dedupeKey: string;
  subject?: Subject;
  /** Extra lines for email, Slack and Teams, e.g. the brief's key points. */
  lines?: string[];
};

function localParts(tz: string, now: Date) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { hhmm: `${g("hour").replace("24", "00")}:${g("minute")}`, weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")) };
}

/** Returns how many notifications were created (duplicates by dedupe key are skipped). */
export async function notify(input: NotifyInput): Promise<number> {
  const info = typeInfo(input.type);
  if (!info) throw new Error(`Unknown notification type ${input.type}`);
  const db = getDb();
  let recipients = [...new Set(input.recipients)].filter((r) => r && r !== input.actorMemberId);
  if (!recipients.length) return 0;

  // Only active people (never agents) who can see the subject.
  const people = await db
    .select({ id: workspaceMembers.id, userId: workspaceMembers.userId, timezone: workspaceMembers.timezone, workingHours: workspaceMembers.workingHours, wsZone: workspaces.timezone, slug: workspaces.slug })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(eq(workspaceMembers.workspaceId, input.workspaceId), inArray(workspaceMembers.id, recipients), eq(workspaceMembers.status, "active"), eq(user.memberType, "human")));
  recipients = people.map((p) => p.id);
  if (input.subject && recipients.length) {
    const s = input.subject;
    if (s.visibility === "private") recipients = recipients.filter((r) => r === s.actorMemberId);
    else if (s.visibility === "team") {
      const onTeam = s.teamId ? await db.select({ id: teamMembers.memberId }).from(teamMembers).where(and(eq(teamMembers.teamId, s.teamId), inArray(teamMembers.memberId, recipients))) : [];
      const ok = new Set(onTeam.map((m) => m.id));
      recipients = recipients.filter((r) => ok.has(r) || r === s.actorMemberId);
    }
  }
  if (!recipients.length) return 0;

  const settings = await db.select().from(notificationSettings).where(inArray(notificationSettings.memberId, recipients));
  const now = new Date();
  let created = 0;
  for (const p of people.filter((x) => recipients.includes(x.id))) {
    const s = settings.find((x) => x.memberId === p.id);
    const local = localParts(p.timezone ?? p.wsZone, now);
    const [ready, push] = await Promise.all([channelReadiness(p.userId, p.id, input.workspaceId), pushReady(p.userId)]);
    const configured: Record<Channel, boolean> = { in_app: true, push, email: ready.email, teams: ready.teams, slack: ready.slack };
    const plan = resolveDelivery(info.category, input.teamId ?? null, withDefaults(s?.prefs), {
      now,
      localHHMM: local.hhmm,
      localWeekday: local.weekday,
      workingDays: p.workingHours?.days ?? [1, 2, 3, 4, 5],
      focusUntil: s?.focusUntil ?? null,
      snoozedUntil: s?.snoozedUntil ?? null,
      configured,
    });
    if (!plan.inApp) continue;
    // FR-088: say why a chosen channel didn't get it (disconnected, unverified email).
    for (const c of plan.channels) {
      const why = c.status === "suppressed" && (EXTERNAL as readonly string[]).includes(c.channel) ? ready.why[c.channel as keyof typeof ready.why] : undefined;
      if (why) c.reason = why;
    }
    const [row] = await db
      .insert(notifications)
      .values({
        workspaceId: input.workspaceId,
        recipientMemberId: p.id,
        type: input.type,
        category: info.category,
        title: input.title.slice(0, 200),
        body: input.body?.slice(0, 500) ?? null,
        href: `/w/${p.slug}${input.path}`,
        actorMemberId: input.actorMemberId ?? null,
        teamId: input.teamId ?? null,
        dedupeKey: input.dedupeKey,
        quiet: plan.quiet,
        lines: input.lines?.slice(0, 12).map((l) => l.slice(0, 300)) ?? null,
      })
      .onConflictDoNothing({ target: [notifications.recipientMemberId, notifications.dedupeKey] })
      .returning({ id: notifications.id });
    if (!row) continue;
    created++;
    await db
      .insert(notificationDeliveries)
      .values([{ notificationId: row.id, channel: "in_app", status: "sent" as const, reason: plan.quiet ? `Silently: ${plan.quiet}` : null }, ...plan.channels.map((c) => ({ notificationId: row.id, channel: c.channel, status: c.status, reason: c.reason }))])
      .onConflictDoNothing();
    if (plan.channels.some((c) => c.channel === "push" && c.status === "queued")) {
      const r = await pushToUser(p.userId, { title: input.title, body: input.body ?? null, url: `/w/${p.slug}${input.path}`, tag: input.dedupeKey }).catch((e) => ({ sent: 0, removed: 0, failed: 1, reason: String(e).slice(0, 120) }));
      await db
        .update(notificationDeliveries)
        .set({ status: r.sent ? "sent" : r.failed ? "failed" : "suppressed", reason: r.sent ? null : r.reason, attempts: 1, updatedAt: new Date() })
        .where(and(eq(notificationDeliveries.notificationId, row.id), eq(notificationDeliveries.channel, "push")));
    }
    if (plan.channels.some((c) => c.status === "queued" && (EXTERNAL as readonly string[]).includes(c.channel))) {
      await deliverQueued(row.id).catch((e) => console.error("channel delivery failed", e instanceof Error ? e.message : e));
    }
  }
  return created;
}

/** Team members (active people), optionally excluding someone. */
export async function teamRecipients(teamId: string, exceptMemberId?: string): Promise<string[]> {
  const rows = await getDb()
    .select({ id: teamMembers.memberId })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), exceptMemberId ? ne(teamMembers.memberId, exceptMemberId) : undefined));
  return rows.map((r) => r.id);
}

/** Workspace admins and owners (active), for integration problems. */
export async function adminRecipients(workspaceId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.status, "active"), inArray(workspaceMembers.role, ["owner", "admin"])));
  return rows.map((r) => r.id);
}

/** Notifications for new or updated activity (manual, check-ins, agents, GitHub). Never throws. */
export async function notifyForActivity(a: {
  id: string;
  workspaceId: string;
  kind: string;
  title: string;
  actorMemberId: string;
  actorName: string;
  actorIsAgent?: boolean;
  teamId: string | null;
  visibility: "private" | "team" | "workspace";
  assigneeMemberId: string | null;
}): Promise<void> {
  try {
    const subject = { visibility: a.visibility, teamId: a.teamId, actorMemberId: a.actorMemberId };
    const base = { workspaceId: a.workspaceId, path: `/activity/${a.id}`, actorMemberId: a.actorMemberId, teamId: a.teamId, subject };
    if (a.kind === "blocker" && a.assigneeMemberId) {
      await notify({ ...base, recipients: [a.assigneeMemberId], type: "blocker.waiting_on_you", title: `${a.actorName} is waiting on you`, body: a.title, dedupeKey: `blocker:${a.id}:${a.assigneeMemberId}` });
    } else if (a.kind === "action" && a.assigneeMemberId) {
      await notify({ ...base, recipients: [a.assigneeMemberId], type: "action.assigned", title: `${a.actorName} assigned you an action item`, body: a.title, dedupeKey: `action:${a.id}:${a.assigneeMemberId}` });
    } else if (a.kind === "decision" && a.teamId) {
      await notify({ ...base, recipients: await teamRecipients(a.teamId, a.actorMemberId), type: "decision.recorded", title: `Decision recorded by ${a.actorName}`, body: a.title, dedupeKey: `decision:${a.id}` });
    } else if (a.kind === "shipped" && a.actorIsAgent && a.teamId) {
      await notify({ ...base, recipients: await teamRecipients(a.teamId, a.actorMemberId), type: "agent.activity", title: `${a.actorName} (agent) shipped`, body: a.title, dedupeKey: `agent:${a.id}` });
    }
    // Shared Slack/Teams channels only ever get records the whole workspace can see.
    if (a.visibility === "workspace" && (a.kind === "decision" || a.kind === "shipped")) {
      const event = a.kind === "decision" ? "decisions" : "shipped";
      await postToWorkspaceChannels({
        workspaceId: a.workspaceId,
        event,
        dedupeKey: `${a.kind}:${a.id}`,
        payload: { title: a.kind === "decision" ? `Decision by ${a.actorName}` : `${a.actorName}${a.actorIsAgent ? " (agent)" : ""} shipped`, body: a.title, path: `/activity/${a.id}` },
      });
    }
  } catch (e) {
    console.error("notification failed", e instanceof Error ? e.message : e);
  }
}
