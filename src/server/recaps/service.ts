import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, gte, inArray, isNotNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { visibleTo } from "@/server/activity/service";
import { aiConfigured, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { activities, checkins, goals, goalUpdates, learningItems, memoryRecords, projects, recaps, teamMembers, teams, user, workspaceMembers, workspaces, type EvidenceRef, type RecapMetric, type RecapMoment, type RecapPeriod, type RecapSubject } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { notify } from "@/server/notifications/emit";
import type { Actor } from "@/server/workspaces/service";
import { CHAPTER_SYSTEM, chapterPrompt, isInsufficient, parseChapters, periodLabel, previousRange, rulesChapters } from "./rules";
import { deleteShare, newShareToken, putShare } from "./share-store";
import { toSnapshot, type RecapSnapshot } from "./snapshot";
import { evidenceTitles } from "./view";

type AiUser = { id: string; isOwner: boolean };
export type Audience = { type: "private" } | { type: "team"; teamId: string } | { type: "workspace" };

const start = (d: string) => new Date(`${d}T00:00:00Z`);
const end = (d: string) => new Date(`${d}T23:59:59.999Z`);

async function myTeamIds(actor: Actor) {
  return (await getDb().select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)))).map((r) => r.id);
}

type VisCols = { vis: SQL.Aliased | typeof activities.visibility | typeof goals.visibility | typeof learningItems.visibility | typeof memoryRecords.visibility | typeof checkins.visibility; team: typeof activities.teamId | typeof goals.teamId | typeof learningItems.teamId | typeof memoryRecords.teamId | typeof checkins.teamId; owner: typeof activities.actorMemberId | typeof goals.ownerMemberId | typeof learningItems.ownerMemberId | typeof memoryRecords.ownerMemberId | typeof checkins.memberId };

/**
 * Records are included only if the whole audience may see them: private recaps use the creator's
 * own view; team recaps add that team's records to workspace-wide ones; workspace recaps use only
 * workspace-wide records. Private records of others never appear anywhere.
 */
function audienceFilter(actor: Actor, teamIds: string[], a: Audience, c: VisCols): SQL {
  const vis = c.vis as typeof activities.visibility;
  if (a.type === "workspace") return eq(vis, "workspace");
  if (a.type === "team") return or(eq(vis, "workspace"), and(eq(vis, "team"), eq(c.team, a.teamId)))!;
  return or(eq(c.owner, actor.memberId), eq(vis, "workspace"), teamIds.length ? and(eq(vis, "team"), inArray(c.team, teamIds)) : sql`false`)!;
}

type Row = { id: string; title: string; at: Date | string | null };
type Range = { from: string; to: string };

/** Deterministic queries (FR-056). Each returns the counted rows, so every number has its evidence. */
async function measure(actor: Actor, subject: RecapSubject, a: Audience, r: Range) {
  const db = getDb();
  const teamIds = await myTeamIds(actor);
  const sid = subject.id;
  const act = and(
    eq(activities.workspaceId, actor.workspaceId),
    a.type === "private" ? visibleTo(actor, teamIds) : audienceFilter(actor, teamIds, a, { vis: activities.visibility, team: activities.teamId, owner: activities.actorMemberId }),
    subject.type === "person" && sid ? eq(activities.actorMemberId, sid) : undefined,
    subject.type === "team" && sid ? eq(activities.teamId, sid) : undefined,
    subject.type === "project" && sid ? eq(activities.projectId, sid) : undefined,
  );
  const inRange = (col: typeof activities.occurredAt | typeof activities.resolvedAt | typeof goalUpdates.publishedAt | typeof learningItems.completedAt | typeof memoryRecords.createdAt) => and(gte(col, start(r.from)), lte(col, end(r.to)));
  const goalScope = and(
    eq(goals.workspaceId, actor.workspaceId),
    audienceFilter(actor, teamIds, a, { vis: goals.visibility, team: goals.teamId, owner: goals.ownerMemberId }),
    subject.type === "team" && sid ? eq(goals.teamId, sid) : undefined,
    subject.type === "project" ? sql`false` : undefined,
  );
  const lib = and(
    eq(learningItems.workspaceId, actor.workspaceId),
    audienceFilter(actor, teamIds, a, { vis: learningItems.visibility, team: learningItems.teamId, owner: learningItems.ownerMemberId }),
    subject.type === "person" && sid ? eq(learningItems.ownerMemberId, sid) : undefined,
    subject.type === "team" && sid ? eq(learningItems.teamId, sid) : undefined,
    subject.type === "project" && sid ? eq(learningItems.projectId, sid) : undefined,
  );
  const mem = and(
    eq(memoryRecords.workspaceId, actor.workspaceId),
    audienceFilter(actor, teamIds, a, { vis: memoryRecords.visibility, team: memoryRecords.teamId, owner: memoryRecords.ownerMemberId }),
    subject.type === "person" && sid ? eq(memoryRecords.ownerMemberId, sid) : undefined,
    subject.type === "team" && sid ? eq(memoryRecords.teamId, sid) : undefined,
    subject.type === "project" && sid ? eq(memoryRecords.projectId, sid) : undefined,
  );
  const ci = and(
    eq(checkins.workspaceId, actor.workspaceId),
    eq(checkins.status, "submitted"),
    a.type === "private" ? or(eq(checkins.memberId, actor.memberId), eq(checkins.visibility, "workspace"), teamIds.length ? inArray(checkins.teamId, teamIds) : sql`false`) : a.type === "workspace" ? eq(checkins.visibility, "workspace") : or(eq(checkins.visibility, "workspace"), eq(checkins.teamId, a.teamId)),
    subject.type === "person" && sid ? eq(checkins.memberId, sid) : undefined,
    subject.type === "team" && sid ? eq(checkins.teamId, sid) : undefined,
    subject.type === "project" ? sql`false` : undefined,
    gte(checkins.checkinDate, r.from),
    lte(checkins.checkinDate, r.to),
  );
  const authorFilter = subject.type === "person" && sid ? eq(goalUpdates.authorMemberId, sid) : undefined;
  const [shipped, decisions, resolved, updates, learned, memories, ci2, actors] = await Promise.all([
    db.select({ id: activities.id, title: activities.title, at: activities.occurredAt }).from(activities).where(and(act, eq(activities.kind, "shipped"), inRange(activities.occurredAt))).orderBy(desc(activities.occurredAt)).limit(500),
    db.select({ id: activities.id, title: activities.title, at: activities.occurredAt }).from(activities).where(and(act, eq(activities.kind, "decision"), inRange(activities.occurredAt))).orderBy(desc(activities.occurredAt)).limit(500),
    db.select({ id: activities.id, title: activities.title, at: activities.resolvedAt }).from(activities).where(and(act, eq(activities.kind, "blocker"), isNotNull(activities.resolvedAt), inRange(activities.resolvedAt))).orderBy(desc(activities.resolvedAt)).limit(500),
    db.select({ id: goalUpdates.id, title: goals.title, at: goalUpdates.publishedAt, status: goalUpdates.status, goalId: goals.id }).from(goalUpdates).innerJoin(goals, eq(goals.id, goalUpdates.goalId)).where(and(goalScope, authorFilter, inRange(goalUpdates.publishedAt))).orderBy(desc(goalUpdates.publishedAt)).limit(500),
    db.select({ id: learningItems.id, title: learningItems.title, at: learningItems.completedAt }).from(learningItems).where(and(lib, isNotNull(learningItems.completedAt), inRange(learningItems.completedAt))).orderBy(desc(learningItems.completedAt)).limit(500),
    db.select({ id: memoryRecords.id, title: memoryRecords.title, at: memoryRecords.createdAt, type: memoryRecords.type }).from(memoryRecords).where(and(mem, ne(memoryRecords.status, "archived"), inRange(memoryRecords.createdAt))).orderBy(desc(memoryRecords.createdAt)).limit(500),
    db.select({ id: checkins.id, title: sql<string>`'Check-in ' || ${checkins.checkinDate}`, at: checkins.checkinDate, memberId: checkins.memberId }).from(checkins).where(ci).limit(2000),
    subject.type === "person" ? Promise.resolve([]) : db.selectDistinct({ id: activities.actorMemberId }).from(activities).innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId)).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(and(act, inRange(activities.occurredAt), eq(user.memberType, "human"))).limit(1000),
  ]);
  const goalDone = [...new Map(updates.filter((u) => u.status === "done").map((u) => [u.goalId, { id: u.goalId, title: u.title, at: u.at }])).values()];
  const memDecisions = memories.filter((m) => m.type === "decision");
  return { shipped, decisions: [...decisions, ...memDecisions], decisionActs: decisions, resolved, updates, goalDone, learned, memories, memDecisions, checkins: ci2, people: new Set([...actors.map((x) => x.id), ...ci2.map((c) => c.memberId)]).size };
}

const ref = (type: EvidenceRef["type"], rows: Row[]) => rows.slice(0, 20).map((r) => ({ type, id: r.id }));
const day = (v: Date | string | null) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").slice(0, 10));

async function compute(actor: Actor, subject: RecapSubject, a: Audience, period: RecapPeriod) {
  const [now, prev] = await Promise.all([measure(actor, subject, a, period), measure(actor, subject, a, previousRange(period))]);
  const m = (key: string, label: string, cur: number, before: number, definition: string, evidence: EvidenceRef[]): RecapMetric => ({ key, label, value: cur, previous: before, definition, evidence });
  const metrics: RecapMetric[] = [
    m("shipped", "things shipped", now.shipped.length, prev.shipped.length, "Work logged as Shipped in the period (by hand, from GitHub, or by agents).", ref("activity", now.shipped)),
    m("decisions", "decisions", now.decisions.length, prev.decisions.length, "Work logged as Decision, plus decisions recorded in Memory, in the period.", [...ref("activity", now.decisionActs), ...ref("memory", now.memDecisions)].slice(0, 20)),
    m("blockers_resolved", "blockers cleared", now.resolved.length, prev.resolved.length, "Blockers marked resolved during the period, whenever they were raised.", ref("activity", now.resolved)),
    m("goal_updates", "goal updates", now.updates.length, prev.updates.length, "Updates published on goals in the period.", ref("goal_update", now.updates)),
    m("goals_done", "goals reached", now.goalDone.length, prev.goalDone.length, "Goals whose update in the period set them to Done (each goal once).", ref("goal", now.goalDone)),
    m("learning", "things learned", now.learned.length, prev.learned.length, "Library items marked Completed in the period.", ref("learning", now.learned)),
    m("memories", "memories recorded", now.memories.length, prev.memories.length, "Decisions, lessons, processes and context saved to Memory in the period.", ref("memory", now.memories)),
  ];
  if (subject.type !== "project") metrics.push(m("checkins", "check-ins", now.checkins.length, prev.checkins.length, "Daily check-ins submitted in the period. Private reflections and energy are never counted or shown.", ref("checkin", now.checkins)));
  // A team-level count only: never a per-person ranking (FR-063 principle).
  if (subject.type !== "person") metrics.push(m("people", "people active", now.people, prev.people, "Distinct people who logged work or checked in during the period. Agents aren't counted.", []));
  const moments: RecapMoment[] = [
    ...now.shipped.slice(0, 5).map((r) => ({ kind: "shipped" as const, title: r.title, date: day(r.at), evidence: { type: "activity" as const, id: r.id } })),
    ...now.decisionActs.slice(0, 3).map((r) => ({ kind: "decision" as const, title: r.title, date: day(r.at), evidence: { type: "activity" as const, id: r.id } })),
    ...now.memDecisions.slice(0, 2).map((r) => ({ kind: "decision" as const, title: r.title, date: day(r.at), evidence: { type: "memory" as const, id: r.id } })),
    ...now.goalDone.slice(0, 3).map((r) => ({ kind: "goal_done" as const, title: r.title, date: day(r.at), evidence: { type: "goal" as const, id: r.id } })),
    ...now.resolved.slice(0, 2).map((r) => ({ kind: "blocker_resolved" as const, title: r.title, date: day(r.at), evidence: { type: "activity" as const, id: r.id } })),
    ...now.learned.slice(0, 2).map((r) => ({ kind: "learning" as const, title: r.title, date: day(r.at), evidence: { type: "learning" as const, id: r.id } })),
    ...now.memories.filter((x) => x.type !== "decision").slice(0, 2).map((r) => ({ kind: "memory" as const, title: r.title, date: day(r.at), evidence: { type: "memory" as const, id: r.id } })),
  ].sort((x, y) => x.date.localeCompare(y.date));
  return { metrics: metrics.filter((x) => x.value || x.previous), moments };
}

async function resolveSubject(actor: Actor, type: RecapSubject["type"], id: string | null): Promise<RecapSubject> {
  const db = getDb();
  if (type === "workspace") return { type, id: null, name: "the workspace" };
  if (type === "person") {
    const memberId = id ?? actor.memberId;
    const [p] = await db.select({ name: user.name }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, actor.workspaceId))).limit(1);
    if (!p) throw new ServiceError("Choose a person in this workspace.", "subjectId");
    return { type, id: memberId, name: memberId === actor.memberId ? "you" : p.name };
  }
  if (type === "team") {
    const [t] = await db.select({ name: teams.name }).from(teams).where(and(eq(teams.id, id ?? ""), eq(teams.workspaceId, actor.workspaceId))).limit(1);
    if (!t) throw new ServiceError("Choose a team.", "subjectId");
    return { type, id, name: t.name };
  }
  const [p] = await db.select({ name: projects.name }).from(projects).where(and(eq(projects.id, id ?? ""), eq(projects.workspaceId, actor.workspaceId))).limit(1);
  if (!p) throw new ServiceError("Choose a project.", "subjectId");
  return { type, id, name: p.name };
}

async function checkAudience(actor: Actor, a: Audience) {
  if (a.type === "team" && !(await myTeamIds(actor)).includes(a.teamId)) throw new ServiceError("You can only share with a team you're on.", "audience");
}

/** Builder preview: the numbers and moments a recap would use, without saving or calling AI. */
export async function previewRecap(actor: Actor, input: { subjectType: RecapSubject["type"]; subjectId: string | null; period: RecapPeriod; audience: Audience }) {
  await checkAudience(actor, input.audience);
  const subject = await resolveSubject(actor, input.subjectType, input.subjectId);
  return { subject, ...(await compute(actor, subject, input.audience, input.period)) };
}

/**
 * Generates a recap (FR-057, FR-058): deterministic metrics and moments, then AI chapters that
 * must cite moments and use only measured numbers; otherwise rules-based chapters.
 */
export async function generateRecap(actor: Actor, u: AiUser, input: { kind: "recap" | "contribution"; subjectType: RecapSubject["type"]; subjectId: string | null; period: RecapPeriod; audience: Audience; recapId?: string | null }): Promise<{ id: string; status: "ready" | "insufficient"; message: string }> {
  assertCan(actor.role, "content.write");
  await checkAudience(actor, input.audience);
  if (input.kind === "contribution" && (input.subjectType !== "person" || (input.subjectId && input.subjectId !== actor.memberId))) throw new ForbiddenError("A contribution record is about yourself.");
  const subject = await resolveSubject(actor, input.subjectType, input.subjectId);
  const { metrics, moments } = await compute(actor, subject, input.audience, input.period);
  const title = input.kind === "contribution" ? `Contribution record: ${periodLabel(input.period)}` : `${subject.type === "person" && subject.id === actor.memberId ? "Your" : `${subject.name}:`} ${periodLabel(input.period)}`.replace(/^Your/, "Your recap,");
  const inputHash = createHash("sha256").update(JSON.stringify([metrics, moments])).digest("hex");
  const db = getDb();
  let existing: typeof recaps.$inferSelect | undefined;
  if (input.recapId) [existing] = await db.select().from(recaps).where(and(eq(recaps.id, input.recapId), eq(recaps.createdByMemberId, actor.memberId))).limit(1);
  const insufficient = isInsufficient(metrics, moments);
  let chapters = insufficient ? [] : rulesChapters(moments);
  let model: string | null = null;
  let message = insufficient ? "Not enough happened in this period to tell a story. The numbers are still shown." : "Recap ready.";
  if (existing && existing.inputHash === inputHash && existing.model) {
    return { id: existing.id, status: existing.status, message: "Nothing changed since it was written, so no AI call was made." };
  }
  if (!insufficient) {
    if (!aiConfigured()) message = "AI isn't available, so the story lists what happened.";
    else {
      const gate = await aiGate(u);
      if (!gate.allowed) {
        await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "recap", model: null, status: "blocked", detail: gate.reason });
        message = `${gate.reason} The story lists what happened.`;
      } else {
        try {
          const res = await callModel({ system: CHAPTER_SYSTEM, user: chapterPrompt(title, periodLabel(input.period), metrics, moments), maxTokens: 900, userId: u.id });
          const parsed = parseChapters(res.text, metrics, moments);
          await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "recap", model: res.model, status: parsed.ok ? "ok" : "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens, detail: parsed.ok ? undefined : parsed.reason });
          if (parsed.ok) {
            chapters = parsed.chapters;
            model = res.model;
          } else message = "The AI story didn't pass our evidence check, so it lists what happened.";
        } catch (e) {
          await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "recap", model: null, status: "error", detail: String(e).slice(0, 200) });
          message = "The AI service didn't respond, so the story lists what happened.";
        }
      }
    }
  }
  const values = {
    workspaceId: actor.workspaceId,
    createdByMemberId: actor.memberId,
    kind: input.kind,
    subject,
    period: input.period,
    title,
    audience: input.audience.type,
    audienceTeamId: input.audience.type === "team" ? input.audience.teamId : null,
    status: (insufficient ? "insufficient" : "ready") as "ready" | "insufficient",
    metrics,
    moments,
    chapters,
    model,
    inputHash,
    generatedAt: new Date(),
  };
  if (existing) {
    await db.update(recaps).set(values).where(eq(recaps.id, existing.id));
    if (existing.shareToken) await refreshShare(actor, existing.id);
    return { id: existing.id, status: values.status, message };
  }
  const [row] = await db.insert(recaps).values(values).returning({ id: recaps.id });
  return { id: row.id, status: values.status, message };
}

// Reading ---------------------------------------------------------------------------------------

function canSeeRecap(actor: Actor, teamIds: string[], r: { createdByMemberId: string; audience: string; audienceTeamId: string | null }) {
  return r.createdByMemberId === actor.memberId || r.audience === "workspace" || (r.audience === "team" && r.audienceTeamId !== null && teamIds.includes(r.audienceTeamId));
}

export async function listRecaps(actor: Actor) {
  const teamIds = await myTeamIds(actor);
  const rows = await getDb()
    .select({ id: recaps.id, title: recaps.title, kind: recaps.kind, status: recaps.status, audience: recaps.audience, audienceTeamId: recaps.audienceTeamId, createdByMemberId: recaps.createdByMemberId, period: recaps.period, generatedAt: recaps.generatedAt, sharedAt: recaps.sharedAt, by: user.name })
    .from(recaps)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, recaps.createdByMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(recaps.workspaceId, actor.workspaceId))
    .orderBy(desc(recaps.generatedAt))
    .limit(200);
  return rows.filter((r) => canSeeRecap(actor, teamIds, r));
}

export async function getRecap(actor: Actor, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ServiceError("That recap doesn't exist.");
  const [r] = await getDb().select().from(recaps).where(and(eq(recaps.id, id), eq(recaps.workspaceId, actor.workspaceId))).limit(1);
  if (!r || !canSeeRecap(actor, await myTeamIds(actor), r)) throw new ServiceError("That recap doesn't exist or you can't see it.");
  return { r, isOwner: r.createdByMemberId === actor.memberId };
}

export async function saveReflection(actor: Actor, id: string, text: string): Promise<void> {
  const { r, isOwner } = await getRecap(actor, id);
  if (!isOwner) throw new ForbiddenError();
  await getDb().update(recaps).set({ reflection: text.trim().slice(0, 5000) || null }).where(eq(recaps.id, r.id));
  if (r.shareToken) await refreshShare(actor, r.id);
}

export async function deleteRecap(actor: Actor, id: string): Promise<void> {
  const { r, isOwner } = await getRecap(actor, id);
  if (!isOwner) throw new ForbiddenError();
  await deleteShare(r.shareToken);
  await getDb().delete(recaps).where(eq(recaps.id, r.id));
}

/** Weekly recap schedule (FR-083): a private weekly recap for the person, then "Your recap is ready". */
export async function weeklyRecapFor(actor: Actor, u: AiUser, today: string, weekStart: number): Promise<{ status: string }> {
  const { periodRange } = await import("./rules");
  // The week that just ended: the schedule fires at the end of the week.
  const period = periodRange("week", today, weekStart);
  const r = await generateRecap(actor, u, { kind: "recap", subjectType: "person", subjectId: actor.memberId, period, audience: { type: "private" } });
  if (r.status === "ready") {
    await notify({ workspaceId: actor.workspaceId, recipients: [actor.memberId], type: "recap.ready", title: "Your weekly recap is ready", body: r.message, path: `/recaps/${r.id}`, dedupeKey: `recap-weekly:${period.from}` });
  }
  return { status: r.status };
}

// Snapshots, sharing and exports (FR-059, FR-062) -------------------------------------------------

/** The export model for a recap the actor can see: PDF, story mode and share links all use it. */
export async function recapSnapshot(actor: Actor, id: string): Promise<{ snapshot: RecapSnapshot; isOwner: boolean; shareToken: string | null }> {
  const { r, isOwner } = await getRecap(actor, id);
  const db = getDb();
  const refs = [...r.chapters.flatMap((c) => c.evidence), ...r.moments.map((m) => m.evidence)];
  const [titles, [ws], [author]] = await Promise.all([
    evidenceTitles(actor, refs),
    db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, actor.workspaceId)).limit(1),
    db.select({ name: user.name }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.id, r.createdByMemberId)).limit(1),
  ]);
  return { snapshot: toSnapshot(r, titles, { workspace: ws?.name ?? "", author: author?.name ?? "", sharedAt: r.sharedAt }), isOwner, shareToken: isOwner ? r.shareToken : null };
}

async function refreshShare(actor: Actor, id: string): Promise<void> {
  const { snapshot, shareToken } = await recapSnapshot(actor, id);
  if (shareToken) await putShare(shareToken, snapshot);
}

/**
 * Publishes a read-only snapshot at /r/<token> (FR-059). Only the creator can share. The snapshot
 * is frozen: it holds titles and text, never record ids or links, and is rewritten when the owner
 * regenerates or edits the reflection. Sharing again keeps the same link.
 */
export async function shareRecap(actor: Actor, id: string): Promise<string> {
  assertCan(actor.role, "content.write");
  const { r, isOwner } = await getRecap(actor, id);
  if (!isOwner) throw new ForbiddenError("Only the person who made this recap can share it.");
  const token = r.shareToken ?? newShareToken();
  const sharedAt = r.sharedAt ?? new Date();
  await getDb().update(recaps).set({ shareToken: token, sharedAt }).where(eq(recaps.id, r.id));
  try {
    const { snapshot } = await recapSnapshot(actor, r.id);
    await putShare(token, snapshot);
  } catch (e) {
    // No blob, no link: undo so the page never shows a link that doesn't work.
    if (!r.shareToken) await getDb().update(recaps).set({ shareToken: null, sharedAt: null }).where(eq(recaps.id, r.id));
    throw e;
  }
  return token;
}

/** Revokes the link: the blob is deleted first, so the page stops before the row changes. */
export async function unshareRecap(actor: Actor, id: string): Promise<void> {
  const { r, isOwner } = await getRecap(actor, id);
  if (!isOwner) throw new ForbiddenError();
  await deleteShare(r.shareToken);
  await getDb().update(recaps).set({ shareToken: null, sharedAt: null }).where(eq(recaps.id, r.id));
}
