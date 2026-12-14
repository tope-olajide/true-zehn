import "server-only";
import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { can, ForbiddenError } from "@/server/authz/policy";
import { aiConfigured, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { ANSWER_SYSTEM, answerUser, checkAnswer, mergeSources, rulesPlan, sourcesPacket, type Source } from "@/server/ask/rules";
import { expandLinks, fetchByIds, recentAll, searchAll } from "@/server/ask/search";
import { getDb } from "@/server/db";
import { standingAnswers, standingQuestions, standingRuns, standingSubscribers, teamMembers, user, workspaceMembers, workspaces, type AskCitation, type OneOnOne, type SourceType, type StandingScope } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { notify } from "@/server/notifications/emit";
import { getDeployContext } from "@/server/platform/context";
import { hopTarget, isStale, nextRun, runDate, snapToSlot } from "@/server/schedules/rules";
import { toActor, type Actor } from "@/server/workspaces/service";
import { answerDiff, canSeeQuestion, diffSummary, groupByView, oneOnOneSlot } from "./rules";

type Question = typeof standingQuestions.$inferSelect;
type AiUser = { id: string; isOwner: boolean };

async function teamIdsOf(workspaceId: string, memberId: string): Promise<Set<string>> {
  const rows = await getDb().select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, workspaceId), eq(teamMembers.memberId, memberId)));
  return new Set(rows.map((r) => r.id));
}

const access = (q: Question) => ({ ownerMemberId: q.ownerMemberId, visibility: q.visibility, teamId: q.scope.teamId });

async function load(actor: Actor, id: string): Promise<Question> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ServiceError("That question doesn't exist.");
  const [q] = await getDb().select().from(standingQuestions).where(and(eq(standingQuestions.id, id), eq(standingQuestions.workspaceId, actor.workspaceId))).limit(1);
  if (!q || !canSeeQuestion({ memberId: actor.memberId, teamIds: await teamIdsOf(actor.workspaceId, actor.memberId) }, access(q))) throw new ServiceError("That question doesn't exist or you can't see it.");
  return q;
}

// Scheduling (same delayed-event pattern as the morning routine: no polling) ----------------------

function slotFor(q: Pick<Question, "kind" | "time" | "days" | "oneOnOne">): { time: string; days: number[] } {
  return q.kind === "before_1on1" && q.oneOnOne ? oneOnOneSlot(q.oneOnOne) : { time: q.time, days: q.days };
}

export async function queueStanding(q: Question): Promise<Date | null> {
  const slot = slotFor(q);
  const next = q.enabled ? nextRun({ ...slot, timeZone: q.timeZone }, new Date()) : null;
  await getDb().update(standingQuestions).set({ nextRunAt: next }).where(eq(standingQuestions.id, q.id));
  if (next) {
    await new AsyncWorkloadsClient()
      .send("truezehn.standing.tick", { data: { questionId: q.id, version: q.version, dueAt: next.getTime(), context: getDeployContext() }, delayUntil: hopTarget(next.getTime(), Date.now()) })
      .catch((e) => console.error("standing event not queued", e instanceof Error ? e.message : e));
  }
  return next;
}

// Answering ---------------------------------------------------------------------------------------

/** Sources for one subscriber, retrieved with that subscriber's own permissions. */
async function sourcesFor(actor: Actor, q: Question, today: string): Promise<Source[]> {
  const base = rulesPlan(q.question, today);
  const plan = { ...base, teamId: q.scope.teamId, projectId: q.scope.projectId, types: q.scope.types.length ? q.scope.types : base.types };
  const { sources: hits } = await searchAll(actor, plan, 6);
  // Broad questions ("what's blocking my team?") match few words: add the newest records in scope.
  const recent = hits.length < 4 ? await recentAll(actor, plan, 4) : [];
  const linked = await expandLinks(actor, hits.slice(0, 6), 4);
  return mergeSources([...hits, ...recent.map((r) => ({ ...r, score: 0 }))], linked, 16);
}

async function writeAnswer(actor: Actor, ai: AiUser, q: Question, sources: Source[]): Promise<{ text: string; status: "answered" | "insufficient" | "unverified" | "sources"; refs: string[]; model: string | null; packet: ReturnType<typeof sourcesPacket> }> {
  const packet = sourcesPacket(sources);
  if (!sources.length) return { text: "Nothing you can see in TrueZehn answers this yet.", status: "insufficient", refs: [], model: null, packet };
  const listing = (why: string) => {
    const refs = [...packet.byRef.keys()].slice(0, 6);
    return { text: `${why}\n${refs.map((r) => `- ${packet.byRef.get(r)!.title} (${packet.byRef.get(r)!.date}) [${r}]`).join("\n")}`, status: "sources" as const, refs, model: null, packet };
  };
  if (!aiConfigured()) return listing("The newest matching records:");
  const gate = await aiGate(ai);
  if (!gate.allowed) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: ai.id, feature: "standing", model: null, status: "blocked", detail: gate.reason });
    return listing(`${gate.reason} The newest matching records:`);
  }
  try {
    const res = await callModel({ system: ANSWER_SYSTEM, user: answerUser(q.question, packet, []), maxTokens: 600, userId: ai.id });
    const checked = checkAnswer(res.text, packet.byRef);
    await recordUsage({ workspaceId: actor.workspaceId, userId: ai.id, feature: "standing", model: res.model, status: checked.status === "unverified" ? "rejected" : "ok", inputTokens: res.inputTokens, outputTokens: res.outputTokens });
    return { text: checked.text, status: checked.status, refs: checked.refs, model: res.model, packet };
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: ai.id, feature: "standing", model: null, status: "error", detail: String(e).slice(0, 200) });
    return listing("The AI service didn't respond. The newest matching records:");
  }
}

type Subscriber = { memberId: string; userId: string; role: Actor["role"]; slug: string; name: string };

async function activeSubscribers(q: Question): Promise<Subscriber[]> {
  return getDb()
    .select({ memberId: workspaceMembers.id, userId: workspaceMembers.userId, role: workspaceMembers.role, slug: workspaces.slug, name: user.name })
    .from(standingSubscribers)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, standingSubscribers.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(eq(standingSubscribers.questionId, q.id), eq(workspaceMembers.status, "active"), eq(user.memberType, "human"), isNull(user.disabledAt)));
}

/**
 * Answers for each subscriber with that subscriber's permissions at delivery time (FR-098).
 * Subscribers who see the same sources share one AI call; each gets their own diff and delivery.
 */
async function deliver(q: Question, subs: Subscriber[], runId: string | null, opts: { notifyPeople: boolean }): Promise<number> {
  const db = getDb();
  const today = runDate(new Date(), q.timeZone);
  const [ownerRow] = await db.select({ userId: workspaceMembers.userId, instanceRole: user.instanceRole }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.id, q.ownerMemberId)).limit(1);
  // AI use is charged to the question's owner (one budget, however many subscribers).
  const ai: AiUser = { id: ownerRow?.userId ?? "", isOwner: ownerRow?.instanceRole === "owner" };
  const views: { sub: Subscriber; actor: Actor; sources: Source[]; keys: string[] }[] = [];
  for (const sub of subs) {
    const actor = toActor({ id: q.workspaceId, slug: sub.slug, role: sub.role, memberId: sub.memberId } as never, sub.userId);
    const teamIds = await teamIdsOf(q.workspaceId, sub.memberId);
    if (!canSeeQuestion({ memberId: sub.memberId, teamIds }, access(q))) continue; // lost access since subscribing
    const sources = await sourcesFor(actor, q, today);
    views.push({ sub, actor, sources, keys: sources.map((s) => `${s.type}:${s.id}`) });
  }
  let delivered = 0;
  for (const group of groupByView(views)) {
    const first = group[0];
    const answer = await writeAnswer(first.actor, ai, q, first.sources);
    const citations: AskCitation[] = answer.refs.map((ref) => ({ ref, type: answer.packet.byRef.get(ref)!.type, id: answer.packet.byRef.get(ref)!.id, date: answer.packet.byRef.get(ref)!.date }));
    for (const v of group) {
      const [prev] = await db.select({ keys: standingAnswers.sourceKeys }).from(standingAnswers).where(and(eq(standingAnswers.questionId, q.id), eq(standingAnswers.memberId, v.sub.memberId))).orderBy(desc(standingAnswers.createdAt)).limit(1);
      const diff = answerDiff(prev?.keys ?? null, v.keys);
      const [row] = await db.insert(standingAnswers).values({ questionId: q.id, runId, memberId: v.sub.memberId, text: answer.text, citations, sourceKeys: v.keys, diff, status: answer.status, model: answer.model }).returning({ id: standingAnswers.id });
      delivered++;
      if (opts.notifyPeople && (diff.first || diff.added.length || answer.status === "answered")) {
        const newTitles = diff.added.map((k) => v.sources.find((s) => `${s.type}:${s.id}` === k)?.title).filter(Boolean) as string[];
        await notify({
          workspaceId: q.workspaceId,
          recipients: [v.sub.memberId],
          type: "standing.answer",
          title: `Standing question: ${q.question.slice(0, 120)}`,
          body: `${diffSummary(diff)} ${answer.text.replace(/\[S\d{1,2}\]/g, "").slice(0, 220)}`,
          lines: newTitles.slice(0, 6).map((t) => `New: ${t}`),
          path: `/questions/${q.id}`,
          dedupeKey: `standing:${row.id}`,
        });
      }
    }
  }
  return delivered;
}

/** Runs one scheduled slot: stale versions dropped, each slot at most once, next slot queued. */
export async function runStanding(input: { questionId: string; version: number; dueAt: number }): Promise<{ status: string; detail?: string }> {
  const db = getDb();
  const [q] = await db.select().from(standingQuestions).where(eq(standingQuestions.id, input.questionId)).limit(1);
  if (isStale({ version: input.version }, q ? { version: q.version, enabled: Boolean(q.enabled) } : null)) return { status: "stale" };
  const [run] = await db.insert(standingRuns).values({ questionId: q.id, slotAt: new Date(input.dueAt), version: q.version }).onConflictDoNothing({ target: [standingRuns.questionId, standingRuns.slotAt] }).returning({ id: standingRuns.id });
  if (!run) return { status: "duplicate" };
  let status: "sent" | "skipped" | "error" = "sent";
  let detail: string | undefined;
  try {
    const subs = await activeSubscribers(q);
    if (!subs.length) [status, detail] = ["skipped", "No active subscribers"];
    else detail = `${await deliver(q, subs, run.id, { notifyPeople: true })} delivered`;
  } catch (e) {
    [status, detail] = ["error", e instanceof Error ? e.message.slice(0, 200) : "failed"];
  }
  await db.update(standingRuns).set({ status, detail: detail ?? null }).where(eq(standingRuns.id, run.id));
  await db.update(standingQuestions).set({ lastRunAt: new Date() }).where(eq(standingQuestions.id, q.id));
  await queueStanding(q);
  return { status, detail };
}

/** "Answer now": a delivery for the person asking only, outside the schedule. */
export async function answerNow(actor: Actor, id: string): Promise<void> {
  const q = await load(actor, id);
  const subs = (await activeSubscribers(q)).filter((s) => s.memberId === actor.memberId);
  if (!subs.length) throw new ServiceError("Subscribe first to get answers.");
  await deliver(q, subs, null, { notifyPeople: false });
}

/** maintenance.daily: requeue questions whose event was lost. */
export async function requeueMissedStanding(): Promise<number> {
  const rows = await getDb().select().from(standingQuestions).where(and(eq(standingQuestions.enabled, 1), or(isNull(standingQuestions.nextRunAt), lt(standingQuestions.nextRunAt, new Date(Date.now() - 15 * 60_000))))).limit(500);
  for (const q of rows) await queueStanding(q);
  return rows.length;
}

// Editing ---------------------------------------------------------------------------------------

export type QuestionInput = { question: string; presetId: string | null; scope: StandingScope; visibility: "private" | "team" | "workspace"; kind: "schedule" | "before_1on1"; time: string; days: number[]; timeZone: string; oneOnOne: OneOnOne | null; inBrief: boolean; enabled: boolean };

async function validate(actor: Actor, input: QuestionInput) {
  if (!can(actor.role, "content.write")) throw new ForbiddenError();
  if (input.question.trim().length < 8 || input.question.length > 300) throw new ServiceError("Ask in 8 to 300 characters.", "question");
  const teamIds = await teamIdsOf(actor.workspaceId, actor.memberId);
  if (input.scope.teamId && !teamIds.has(input.scope.teamId)) throw new ServiceError("Choose one of your teams.", "teamId");
  if (input.visibility === "team" && !input.scope.teamId) throw new ServiceError("Pick a team to share it with that team.", "visibility");
  if (input.kind === "schedule" && !input.days.length) throw new ServiceError("Pick at least one day.", "days");
  if (input.kind === "before_1on1" && !input.oneOnOne) throw new ServiceError("Set when your 1:1 is.", "oneOnOne");
  try {
    new Intl.DateTimeFormat("en", { timeZone: input.timeZone });
  } catch {
    throw new ServiceError("Unknown time zone.", "timeZone");
  }
  return { ...input, question: input.question.trim(), time: snapToSlot(input.time) };
}

export async function createQuestion(actor: Actor, input: QuestionInput): Promise<{ id: string }> {
  const v = await validate(actor, input);
  const db = getDb();
  const [q] = await db
    .insert(standingQuestions)
    .values({ workspaceId: actor.workspaceId, ownerMemberId: actor.memberId, question: v.question, presetId: v.presetId, scope: v.scope, visibility: v.visibility, kind: v.kind, time: v.time, days: v.days, timeZone: v.timeZone, oneOnOne: v.oneOnOne, inBrief: v.inBrief, enabled: v.enabled ? 1 : 0 })
    .returning();
  await db.insert(standingSubscribers).values({ questionId: q.id, memberId: actor.memberId });
  await queueStanding(q);
  return { id: q.id };
}

export async function updateQuestion(actor: Actor, id: string, input: QuestionInput): Promise<void> {
  const q = await load(actor, id);
  if (q.ownerMemberId !== actor.memberId) throw new ForbiddenError("Only the person who asked it can change it.");
  const v = await validate(actor, input);
  const [updated] = await getDb()
    .update(standingQuestions)
    .set({ question: v.question, scope: v.scope, visibility: v.visibility, kind: v.kind, time: v.time, days: v.days, timeZone: v.timeZone, oneOnOne: v.oneOnOne, inBrief: v.inBrief, enabled: v.enabled ? 1 : 0, version: q.version + 1, updatedAt: new Date() })
    .where(eq(standingQuestions.id, q.id))
    .returning();
  await queueStanding(updated);
}

export async function deleteQuestion(actor: Actor, id: string): Promise<void> {
  const q = await load(actor, id);
  if (q.ownerMemberId !== actor.memberId) throw new ForbiddenError("Only the person who asked it can delete it.");
  await getDb().delete(standingQuestions).where(eq(standingQuestions.id, q.id));
}

export async function setSubscribed(actor: Actor, id: string, on: boolean): Promise<void> {
  const q = await load(actor, id);
  const db = getDb();
  if (on) await db.insert(standingSubscribers).values({ questionId: q.id, memberId: actor.memberId }).onConflictDoNothing();
  else await db.delete(standingSubscribers).where(and(eq(standingSubscribers.questionId, q.id), eq(standingSubscribers.memberId, actor.memberId)));
}

// Reading ---------------------------------------------------------------------------------------

export async function listQuestions(actor: Actor) {
  const db = getDb();
  const teamIds = await teamIdsOf(actor.workspaceId, actor.memberId);
  const [rows, subs] = await Promise.all([
    db.select({ q: standingQuestions, ownerName: user.name }).from(standingQuestions).innerJoin(workspaceMembers, eq(workspaceMembers.id, standingQuestions.ownerMemberId)).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(standingQuestions.workspaceId, actor.workspaceId)).orderBy(desc(standingQuestions.createdAt)).limit(300),
    db.select({ questionId: standingSubscribers.questionId }).from(standingSubscribers).where(eq(standingSubscribers.memberId, actor.memberId)),
  ]);
  const mine = new Set(subs.map((s) => s.questionId));
  return rows.filter((r) => canSeeQuestion({ memberId: actor.memberId, teamIds }, access(r.q))).map((r) => ({ ...r.q, ownerName: r.ownerName, subscribed: mine.has(r.q.id), isOwner: r.q.ownerMemberId === actor.memberId }));
}

/** A question with this reader's own answers; citations re-checked against their access now. */
export async function getQuestion(actor: Actor, id: string) {
  const q = await load(actor, id);
  const db = getDb();
  const [answers, subCount, subscribed] = await Promise.all([
    db.select().from(standingAnswers).where(and(eq(standingAnswers.questionId, q.id), eq(standingAnswers.memberId, actor.memberId))).orderBy(desc(standingAnswers.createdAt)).limit(20),
    db.select({ memberId: standingSubscribers.memberId }).from(standingSubscribers).where(eq(standingSubscribers.questionId, q.id)),
    db.select({ memberId: standingSubscribers.memberId }).from(standingSubscribers).where(and(eq(standingSubscribers.questionId, q.id), eq(standingSubscribers.memberId, actor.memberId))).limit(1),
  ]);
  const keys = [...new Set(answers.flatMap((a) => [...a.citations.map((c) => `${c.type}:${c.id}`), ...a.diff.added]))];
  const byType = new Map<SourceType, string[]>();
  for (const k of keys) {
    const [t, i] = k.split(":") as [SourceType, string];
    byType.set(t, [...(byType.get(t) ?? []), i]);
  }
  const visible = new Map<string, { title: string; href: string }>();
  for (const [t, ids] of byType) for (const s of await fetchByIds(actor, t, ids)) visible.set(`${s.type}:${s.id}`, { title: s.title, href: `/w/${actor.workspaceSlug}${s.href}` });
  return { q, answers, visible, subscribers: subCount.length, subscribed: subscribed.length > 0, isOwner: q.ownerMemberId === actor.memberId };
}

/** Morning Brief "Standing answers" (FR-094): your latest answer per question from the last week. */
export async function standingForBrief(actor: Actor) {
  const db = getDb();
  const rows = await db
    .select({ id: standingAnswers.id, questionId: standingAnswers.questionId, text: standingAnswers.text, diff: standingAnswers.diff, createdAt: standingAnswers.createdAt, question: standingQuestions.question })
    .from(standingAnswers)
    .innerJoin(standingQuestions, eq(standingQuestions.id, standingAnswers.questionId))
    .where(and(eq(standingAnswers.memberId, actor.memberId), eq(standingQuestions.inBrief, true), eq(standingQuestions.workspaceId, actor.workspaceId)))
    .orderBy(desc(standingAnswers.createdAt))
    .limit(30);
  const seen = new Set<string>();
  return rows.filter((r) => r.createdAt > new Date(Date.now() - 7 * 86_400_000) && !seen.has(r.questionId) && seen.add(r.questionId)).slice(0, 4);
}

