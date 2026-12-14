import { emitEvent } from "@/server/api/webhooks";
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, like, lt, lte, notInArray, or } from "drizzle-orm";
import { localTime } from "@/lib/time";
import { getDb } from "@/server/db";
import {
  activities,
  checkinActivities,
  checkinAnswers,
  checkinQuestions,
  checkins,
  holidays,
  leavePeriods,
  planItems,
  teamMembers,
  teams,
  user,
  workspaceMembers,
  workspaces as workspacesTable,
} from "@/server/db/schema";
import { audit } from "@/server/audit";
import { notifyForActivity } from "@/server/notifications/emit";
import { assertCan, can, canManageTeam, ForbiddenError } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import type { Actor } from "@/server/workspaces/service";
import { canSeeCheckin, carriedTexts, dayState, isEditable, parsePlanLines, routeBlockers, type CheckinRecord, type DayState, type FollowUp } from "./rules";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export type TeamSchedule = { id: string; name: string; checkinDays: number[]; checkinDueTime: string; myRole: "lead" | "member" };

export async function myTeamsWithSchedule(actor: Actor): Promise<TeamSchedule[]> {
  return getDb()
    .select({ id: teams.id, name: teams.name, checkinDays: teams.checkinDays, checkinDueTime: teams.checkinDueTime, myRole: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)))
    .orderBy(asc(teams.name));
}

const checkinColumns = {
  id: checkins.id,
  memberId: checkins.memberId,
  teamId: checkins.teamId,
  checkinDate: checkins.checkinDate,
  status: checkins.status,
  snoozedUntil: checkins.snoozedUntil,
  progress: checkins.progress,
  plan: checkins.plan,
  blockers: checkins.blockers,
  learning: checkins.learning,
  reflection: checkins.reflection,
  energy: checkins.energy,
  visibility: checkins.visibility,
  submittedAt: checkins.submittedAt,
};

/** Team-facing columns: reflection and energy are never selected for anyone but the author (FR-021). */
const { reflection: _reflection, energy: _energy, ...publicColumns } = checkinColumns;

export async function dayContext(actor: Actor, memberIds: string[], from: string, to: string) {
  const db = getDb();
  const [hol, leave] = await Promise.all([
    db.select({ d: holidays.holidayDate }).from(holidays).where(and(eq(holidays.workspaceId, actor.workspaceId), gte(holidays.holidayDate, from), lte(holidays.holidayDate, to))),
    memberIds.length
      ? db
          .select({ memberId: leavePeriods.memberId, startsOn: leavePeriods.startsOn, endsOn: leavePeriods.endsOn })
          .from(leavePeriods)
          .where(and(eq(leavePeriods.workspaceId, actor.workspaceId), inArray(leavePeriods.memberId, memberIds), lte(leavePeriods.startsOn, to), gte(leavePeriods.endsOn, from)))
      : Promise.resolve([]),
  ]);
  return { holidays: new Set(hol.map((h) => h.d)), leave };
}

/** Everything the author's check-in page needs for a date. */
export async function myCheckinDay(actor: Actor, today: string) {
  const db = getDb();
  const [mine, prevRows, history, myTeamsList] = await Promise.all([
    db.select(checkinColumns).from(checkins).where(and(eq(checkins.memberId, actor.memberId), eq(checkins.checkinDate, today))).limit(1),
    db
      .select({ id: checkins.id, checkinDate: checkins.checkinDate })
      .from(checkins)
      .where(and(eq(checkins.memberId, actor.memberId), lt(checkins.checkinDate, today), eq(checkins.status, "submitted")))
      .orderBy(desc(checkins.checkinDate))
      .limit(1),
    db
      .select({ id: checkins.id, checkinDate: checkins.checkinDate, status: checkins.status, progress: checkins.progress, plan: checkins.plan })
      .from(checkins)
      .where(and(eq(checkins.memberId, actor.memberId), lt(checkins.checkinDate, today)))
      .orderBy(desc(checkins.checkinDate))
      .limit(14),
    myTeamsWithSchedule(actor),
  ]);
  const current = mine[0] ?? null;
  const prev = prevRows[0] ?? null;
  const [followUp, todayItems, questions, answers, attached, suggestions, ctx] = await Promise.all([
    prev
      ? db
          .select({ id: planItems.id, text: planItems.text, state: planItems.state })
          .from(planItems)
          .where(eq(planItems.checkinId, prev.id))
          .orderBy(asc(planItems.position))
      : Promise.resolve([]),
    current ? db.select({ id: planItems.id, text: planItems.text, state: planItems.state }).from(planItems).where(eq(planItems.checkinId, current.id)).orderBy(asc(planItems.position)) : Promise.resolve([]),
    myTeamsList.length
      ? db
          .select({ id: checkinQuestions.id, teamId: checkinQuestions.teamId, text: checkinQuestions.text })
          .from(checkinQuestions)
          .where(and(inArray(checkinQuestions.teamId, myTeamsList.map((t) => t.id)), isNull(checkinQuestions.archivedAt)))
          .orderBy(asc(checkinQuestions.position), asc(checkinQuestions.createdAt))
      : Promise.resolve([]),
    current ? db.select({ questionId: checkinAnswers.questionId, answer: checkinAnswers.answer }).from(checkinAnswers).where(eq(checkinAnswers.checkinId, current.id)) : Promise.resolve([]),
    current ? db.select({ activityId: checkinActivities.activityId }).from(checkinActivities).where(eq(checkinActivities.checkinId, current.id)) : Promise.resolve([]),
    // Suggested activity (FR-019): the author's own manual or integration work from the last 36 hours.
    db
      .select({ id: activities.id, title: activities.title, kind: activities.kind, source: activities.source, visibility: activities.visibility })
      .from(activities)
      .where(and(eq(activities.workspaceId, actor.workspaceId), eq(activities.actorMemberId, actor.memberId), gte(activities.occurredAt, new Date(Date.now() - 36 * 3_600_000)), notInArray(activities.source, ["checkin"])))
      .orderBy(desc(activities.occurredAt))
      .limit(15),
    dayContext(actor, [actor.memberId], today, today),
  ]);
  return { current, prev, followUp: followUp.filter((f) => f.state === "open" || f.state === "carried"), todayItems, history, teams: myTeamsList, questions, answers, attached: attached.map((a) => a.activityId), suggestions, ctx };
}

export type SaveInput = {
  date: string;
  teamId: string | null;
  progress: string | null;
  plan: string | null;
  blockers: { text: string; waitingOnMemberId: string | null }[];
  learning: string | null;
  reflection: string | null;
  energy: number | null;
  visibility: "team" | "workspace";
  followUps: FollowUp[];
  answers: { questionId: string; answer: string }[];
  attachedIds: string[];
};

/** Saves (submits or edits) today's check-in and routes blockers and plans into the brief. */
export async function saveCheckin(actor: Actor, input: SaveInput, today: string): Promise<void> {
  assertCan(actor.role, "content.write");
  if (!isEditable({ checkinDate: input.date }, today)) throw new ServiceError("Past check-ins can't be changed.");
  const db = getDb();
  const myTeamsList = await myTeamsWithSchedule(actor);
  if (input.teamId && !myTeamsList.some((t) => t.id === input.teamId)) throw new ServiceError("Choose one of your teams.", "teamId");
  const visibility = input.teamId ? input.visibility : "workspace";
  const waitIds = input.blockers.map((b) => b.waitingOnMemberId).filter(Boolean) as string[];
  if (waitIds.length) {
    const ok = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), inArray(workspaceMembers.id, waitIds), eq(workspaceMembers.status, "active")));
    if (ok.length !== new Set(waitIds).size) throw new ServiceError("Choose people from this workspace.", "blockers");
  }
  const questionIds = input.answers.map((a) => a.questionId);
  if (questionIds.length) {
    const qs = await db.select({ id: checkinQuestions.id, teamId: checkinQuestions.teamId }).from(checkinQuestions).where(inArray(checkinQuestions.id, questionIds));
    if (qs.some((q) => !myTeamsList.some((t) => t.id === q.teamId)) || qs.length !== new Set(questionIds).size) throw new ServiceError("Unknown question.");
  }
  if (input.attachedIds.length) {
    const own = await db.select({ id: activities.id }).from(activities).where(and(eq(activities.workspaceId, actor.workspaceId), eq(activities.actorMemberId, actor.memberId), inArray(activities.id, input.attachedIds)));
    if (own.length !== new Set(input.attachedIds).size) throw new ServiceError("You can only attach your own activity.");
  }

  const checkinId = await db.transaction(async (tx) => {
    const now = new Date();
    const values = {
      workspaceId: actor.workspaceId,
      memberId: actor.memberId,
      teamId: input.teamId,
      checkinDate: input.date,
      status: "submitted" as const,
      snoozedUntil: null,
      progress: input.progress,
      plan: input.plan,
      blockers: input.blockers,
      learning: input.learning,
      reflection: input.reflection,
      energy: input.energy,
      visibility,
      submittedAt: now,
      updatedAt: now,
    };
    const [row] = await tx
      .insert(checkins)
      .values(values)
      .onConflictDoUpdate({ target: [checkins.memberId, checkins.checkinDate], set: values })
      .returning({ id: checkins.id });
    const checkinId = row.id;

    // Plan follow-up on the previous check-in's items.
    const prevIds = input.followUps.map((f) => f.id);
    const prevItems = prevIds.length
      ? await tx.select({ id: planItems.id, text: planItems.text }).from(planItems).where(and(eq(planItems.memberId, actor.memberId), inArray(planItems.id, prevIds)))
      : [];
    for (const f of input.followUps) {
      if (prevItems.some((p) => p.id === f.id)) await tx.update(planItems).set({ state: f.state, updatedAt: now }).where(eq(planItems.id, f.id));
    }
    // Today's plan items: carried-over items first, then the typed plan.
    await tx.delete(planItems).where(eq(planItems.checkinId, checkinId));
    const carried = carriedTexts(prevItems, input.followUps);
    const typed = parsePlanLines(input.plan).filter((t) => !carried.some((c) => c.text === t));
    const items = [...carried.map((c) => ({ text: c.text, carriedFromId: c.fromId })), ...typed.map((t) => ({ text: t, carriedFromId: null }))];
    if (items.length) {
      await tx.insert(planItems).values(items.map((it, i) => ({ workspaceId: actor.workspaceId, checkinId, memberId: actor.memberId, text: it.text, carriedFromId: it.carriedFromId, position: i })));
    }

    await tx.delete(checkinAnswers).where(eq(checkinAnswers.checkinId, checkinId));
    const answers = input.answers.filter((a) => a.answer.trim());
    if (answers.length) await tx.insert(checkinAnswers).values(answers.map((a) => ({ checkinId, questionId: a.questionId, answer: a.answer.trim() })));
    await tx.delete(checkinActivities).where(eq(checkinActivities.checkinId, checkinId));
    if (input.attachedIds.length) await tx.insert(checkinActivities).values([...new Set(input.attachedIds)].map((activityId) => ({ checkinId, activityId })));

    await syncCheckinActivities(tx, actor, checkinId, { ...values, plan: [...carried.map((c) => c.text), ...typed].join("\n") || null });
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "checkin.submitted", targetType: "checkin", targetId: checkinId });
    return checkinId;
  });
  await notifyCheckinBlockers(actor.workspaceId, checkinId);
  // Reflections and energy are private and never leave the check-in.
  if (visibility === "workspace") await emitEvent(actor.workspaceId, "checkin.submitted", { id: checkinId, date: input.date, member_id: actor.memberId, progress: input.progress, plan: input.plan, blockers: input.blockers.map((b) => b.text) });
}

/** Notifies the people check-in blockers wait on (deduped per blocker and person). */
export async function notifyCheckinBlockers(workspaceId: string, checkinId: string): Promise<void> {
  const rows = await getDb()
    .select({ id: activities.id, title: activities.title, actorMemberId: activities.actorMemberId, teamId: activities.teamId, visibility: activities.visibility, assigneeMemberId: activities.assigneeMemberId, actorName: user.name, memberType: user.memberType })
    .from(activities)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(activities.workspaceId, workspaceId), eq(activities.externalId, checkinId), eq(activities.kind, "blocker")));
  for (const r of rows) await notifyForActivity({ ...r, workspaceId, kind: "blocker", actorIsAgent: r.memberType === "agent" });
}

/**
 * Check-ins feed the shared activity model: blockers (to "Your attention" of the person waited on),
 * plans (to teammates' "What's next"), and progress. Private fields never leave the check-in.
 */
async function syncCheckinActivities(
  tx: Tx,
  actor: Actor,
  checkinId: string,
  c: { teamId: string | null; visibility: "team" | "workspace"; progress: string | null; plan: string | null; blockers: { text: string; waitingOnMemberId: string | null }[] },
) {
  const prefix = `checkin:${checkinId}:`;
  const wanted: { key: string; kind: "blocker" | "plan" | "progress"; title: string; body: string | null; assigneeMemberId: string | null }[] = routeBlockers(checkinId, c.blockers).map((b) => ({ ...b, kind: "blocker" as const }));
  const plan = parsePlanLines(c.plan);
  if (plan.length) wanted.push({ key: `${prefix}plan`, kind: "plan", title: plan.length > 1 ? `${plan[0]} (+${plan.length - 1} more)` : plan[0], body: plan.map((p) => `• ${p}`).join("\n"), assigneeMemberId: null });
  const progressFirst = c.progress?.split(/\r?\n/).find((l) => l.trim())?.trim();
  if (progressFirst) wanted.push({ key: `${prefix}progress`, kind: "progress", title: progressFirst.slice(0, 160), body: c.progress, assigneeMemberId: null });

  const keys = wanted.map((w) => w.key);
  await tx
    .delete(activities)
    .where(and(eq(activities.workspaceId, actor.workspaceId), like(activities.idempotencyKey, `${prefix}%`), keys.length ? notInArray(activities.idempotencyKey, keys) : undefined));
  for (const w of wanted) {
    const set = { kind: w.kind, title: w.title, body: w.body, teamId: c.teamId, visibility: c.visibility, assigneeMemberId: w.assigneeMemberId };
    await tx
      .insert(activities)
      .values({ workspaceId: actor.workspaceId, actorMemberId: actor.memberId, source: "checkin", externalId: checkinId, idempotencyKey: w.key, ...set })
      .onConflictDoUpdate({ target: [activities.workspaceId, activities.idempotencyKey], set });
  }
}

/** Not working today, snooze for two hours, or clear (FR-022). Never overwrites a submitted check-in. */
export async function setDayStatus(actor: Actor, date: string, op: "not_working" | "snooze" | "clear"): Promise<void> {
  const db = getDb();
  const [existing] = await db.select({ id: checkins.id, status: checkins.status }).from(checkins).where(and(eq(checkins.memberId, actor.memberId), eq(checkins.checkinDate, date))).limit(1);
  if (existing?.status === "submitted") throw new ServiceError("You've already checked in today.");
  if (op === "clear") {
    if (existing) await db.delete(checkins).where(eq(checkins.id, existing.id));
    return;
  }
  const status = op === "not_working" ? ("not_working" as const) : ("snoozed" as const);
  const snoozedUntil = op === "snooze" ? new Date(Date.now() + 2 * 3_600_000) : null;
  await db
    .insert(checkins)
    .values({ workspaceId: actor.workspaceId, memberId: actor.memberId, checkinDate: date, status, snoozedUntil })
    .onConflictDoUpdate({ target: [checkins.memberId, checkins.checkinDate], set: { status, snoozedUntil, updatedAt: new Date() } });
}

export type TeamPerson = {
  memberId: string;
  name: string;
  username: string | null;
  isAgent: boolean;
  state: DayState;
  checkin: Omit<CheckinRecord, "reflection" | "energy"> | null;
  answers: { questionId: string; answer: string }[];
  planItems: { text: string; state: string; carried: boolean }[];
};

/** A team's check-ins for a date, as a teammate sees them: private fields are never selected for others. */
export async function teamDay(actor: Actor, teamId: string, date: string, workspaceZone: string) {
  const db = getDb();
  const myTeamsList = await myTeamsWithSchedule(actor);
  const team = myTeamsList.find((t) => t.id === teamId);
  if (!team && !can(actor.role, "teams.viewAllPrivate")) return null;
  const [teamRow] = await db.select({ id: teams.id, name: teams.name, checkinDays: teams.checkinDays, checkinDueTime: teams.checkinDueTime, visibility: teams.visibility }).from(teams).where(and(eq(teams.workspaceId, actor.workspaceId), eq(teams.id, teamId))).limit(1);
  if (!teamRow) return null;
  const people = await db
    .select({ memberId: workspaceMembers.id, name: user.name, username: user.username, timezone: workspaceMembers.timezone, teamRole: teamMembers.role, memberType: user.memberType })
    .from(teamMembers)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, teamMembers.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(teamMembers.teamId, teamId), eq(workspaceMembers.status, "active")))
    .orderBy(asc(user.name));
  const ids = people.map((p) => p.memberId);
  const viewer = { memberId: actor.memberId, teamIds: new Set(myTeamsList.map((t) => t.id)) };
  const [rows, questions, ctx] = await Promise.all([
    ids.length ? db.select(publicColumns).from(checkins).where(and(inArray(checkins.memberId, ids), eq(checkins.checkinDate, date))) : Promise.resolve([]),
    db.select({ id: checkinQuestions.id, text: checkinQuestions.text, archivedAt: checkinQuestions.archivedAt }).from(checkinQuestions).where(eq(checkinQuestions.teamId, teamId)).orderBy(asc(checkinQuestions.position), asc(checkinQuestions.createdAt)),
    dayContext(actor, ids, date, date),
  ]);
  const visibleRows = rows.filter((r) => canSeeCheckin(viewer, r) || r.memberId === actor.memberId);
  const checkinIds = visibleRows.map((r) => r.id);
  const [answers, items] = await Promise.all([
    checkinIds.length ? db.select({ checkinId: checkinAnswers.checkinId, questionId: checkinAnswers.questionId, answer: checkinAnswers.answer }).from(checkinAnswers).where(inArray(checkinAnswers.checkinId, checkinIds)) : Promise.resolve([]),
    checkinIds.length ? db.select({ checkinId: planItems.checkinId, text: planItems.text, state: planItems.state, carriedFromId: planItems.carriedFromId }).from(planItems).where(inArray(planItems.checkinId, checkinIds)).orderBy(asc(planItems.position)) : Promise.resolve([]),
  ]);
  const now = new Date();
  const result: TeamPerson[] = people.map((p) => {
    const row = visibleRows.find((r) => r.memberId === p.memberId) ?? null;
    const pub = row;
    const tz = p.timezone ?? workspaceZone;
    const state = dayState(row, date, { teamDays: teamRow.checkinDays, holidays: ctx.holidays, leave: ctx.leave.filter((l) => l.memberId === p.memberId) }, localTime(tz, now), teamRow.checkinDueTime, now);
    return {
      memberId: p.memberId,
      name: p.name,
      username: p.username,
      isAgent: p.memberType === "agent",
      state,
      checkin: pub && pub.status === "submitted" ? pub : null,
      answers: row ? answers.filter((a) => a.checkinId === row.id).map(({ questionId, answer }) => ({ questionId, answer })) : [],
      planItems: row ? items.filter((i) => i.checkinId === row.id).map((i) => ({ text: i.text, state: i.state, carried: Boolean(i.carriedFromId) })) : [],
    };
  });
  return { team: { ...teamRow, myRole: team?.myRole ?? null, canManage: canManageTeam(actor.role, team?.myRole ?? null) }, people: result, questions };
}

export async function addQuestion(actor: Actor, teamId: string, text: string): Promise<void> {
  const myRole = (await myTeamsWithSchedule(actor)).find((t) => t.id === teamId)?.myRole ?? null;
  if (!canManageTeam(actor.role, myRole)) throw new ForbiddenError();
  const db = getDb();
  const existing = await db.select({ id: checkinQuestions.id }).from(checkinQuestions).where(and(eq(checkinQuestions.teamId, teamId), isNull(checkinQuestions.archivedAt)));
  if (existing.length >= 5) throw new ServiceError("A team can have up to 5 custom questions.", "text");
  await db.insert(checkinQuestions).values({ workspaceId: actor.workspaceId, teamId, text, position: existing.length });
}

export async function archiveQuestion(actor: Actor, questionId: string): Promise<void> {
  const db = getDb();
  const [q] = await db.select({ teamId: checkinQuestions.teamId }).from(checkinQuestions).where(and(eq(checkinQuestions.workspaceId, actor.workspaceId), eq(checkinQuestions.id, questionId))).limit(1);
  if (!q) throw new ServiceError("That question doesn't exist.");
  const myRole = (await myTeamsWithSchedule(actor)).find((t) => t.id === q.teamId)?.myRole ?? null;
  if (!canManageTeam(actor.role, myRole)) throw new ForbiddenError();
  await db.update(checkinQuestions).set({ archivedAt: new Date() }).where(eq(checkinQuestions.id, questionId));
}

export async function setSchedule(actor: Actor, teamId: string, days: number[], dueTime: string): Promise<void> {
  const myRole = (await myTeamsWithSchedule(actor)).find((t) => t.id === teamId)?.myRole ?? null;
  if (!canManageTeam(actor.role, myRole)) throw new ForbiddenError();
  await getDb().update(teams).set({ checkinDays: days, checkinDueTime: dueTime, updatedAt: new Date() }).where(and(eq(teams.workspaceId, actor.workspaceId), eq(teams.id, teamId)));
}

export async function listHolidays(actor: Actor) {
  return getDb().select({ id: holidays.id, holidayDate: holidays.holidayDate, name: holidays.name }).from(holidays).where(eq(holidays.workspaceId, actor.workspaceId)).orderBy(asc(holidays.holidayDate));
}

export async function addHoliday(actor: Actor, date: string, name: string): Promise<void> {
  assertCan(actor.role, "workspace.update");
  await getDb().insert(holidays).values({ workspaceId: actor.workspaceId, holidayDate: date, name }).onConflictDoUpdate({ target: [holidays.workspaceId, holidays.holidayDate], set: { name } });
}

export async function removeHoliday(actor: Actor, id: string): Promise<void> {
  assertCan(actor.role, "workspace.update");
  await getDb().delete(holidays).where(and(eq(holidays.workspaceId, actor.workspaceId), eq(holidays.id, id)));
}

export async function myLeave(actor: Actor) {
  return getDb()
    .select({ id: leavePeriods.id, startsOn: leavePeriods.startsOn, endsOn: leavePeriods.endsOn, note: leavePeriods.note })
    .from(leavePeriods)
    .where(and(eq(leavePeriods.workspaceId, actor.workspaceId), eq(leavePeriods.memberId, actor.memberId)))
    .orderBy(desc(leavePeriods.startsOn))
    .limit(20);
}

export async function addLeave(actor: Actor, startsOn: string, endsOn: string, note: string | null): Promise<void> {
  if (endsOn < startsOn) throw new ServiceError("The end date can't be before the start date.", "endsOn");
  await getDb().insert(leavePeriods).values({ workspaceId: actor.workspaceId, memberId: actor.memberId, startsOn, endsOn, note });
}

export async function removeLeave(actor: Actor, id: string): Promise<void> {
  await getDb().delete(leavePeriods).where(and(eq(leavePeriods.workspaceId, actor.workspaceId), eq(leavePeriods.memberId, actor.memberId), eq(leavePeriods.id, id)));
}

/** Own non-private activity for "Draft from my work" (private items never go to AI). */
export async function myRecentWork(actor: Actor) {
  return getDb()
    .select({ id: activities.id, kind: activities.kind, title: activities.title })
    .from(activities)
    .where(
      and(
        eq(activities.workspaceId, actor.workspaceId),
        eq(activities.actorMemberId, actor.memberId),
        gte(activities.occurredAt, new Date(Date.now() - 36 * 3_600_000)),
        notInArray(activities.source, ["checkin"]),
        or(eq(activities.visibility, "team"), eq(activities.visibility, "workspace")),
      ),
    )
    .orderBy(desc(activities.occurredAt))
    .limit(20);
}

/** The actor's local date (YYYY-MM-DD) and zone, from their profile or the workspace. */
export async function actorToday(actor: Actor): Promise<{ today: string; tz: string }> {
  const [row] = await getDb()
    .select({ memberZone: workspaceMembers.timezone, wsZone: workspacesTable.timezone })
    .from(workspaceMembers)
    .innerJoin(workspacesTable, eq(workspacesTable.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.id, actor.memberId))
    .limit(1);
  const tz = row?.memberZone ?? row?.wsZone ?? "UTC";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return { today: parts, tz };
}
