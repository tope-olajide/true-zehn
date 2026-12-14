import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { visibleTo } from "@/server/activity/service";
import { aiConfigured, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { getDb } from "@/server/db";
import { activities, goalJournalStories, goalMilestones, goalUpdates, recordLinks, teamMembers, user, workspaceMembers } from "@/server/db/schema";
import { ForbiddenError } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import type { Actor } from "@/server/workspaces/service";
import {
  DRAFT_SYSTEM,
  draftUser,
  fallbackDraft,
  journalPacket,
  keywordSuggestions,
  LINKS_SYSTEM,
  linksUser,
  parseDraft,
  parseLinks,
  parseStory,
  rulesStory,
  safeForGoal,
  STORY_SYSTEM,
  storySignature,
  storyUser,
  type GoalDraft,
  type PacketGoal,
  type PacketMilestone,
  type PacketUpdate,
  type PacketWork,
} from "./ai";
import { canUpdateGoal } from "./rules";
import { GOAL_LINK, linkActivity, loadGoal } from "./service";

type AiUser = { id: string; isOwner: boolean };

/**
 * Everything a goal's AI packets may draw on. Linked work is read without the viewer's filter and
 * then reduced by safeForGoal, so a saved story never contains something a follower can't see.
 */
async function journal(goalId: string) {
  const db = getDb();
  const [updates, work, milestones] = await Promise.all([
    db
      .select({ id: goalUpdates.id, body: goalUpdates.body, status: goalUpdates.status, progress: goalUpdates.progress, confidence: goalUpdates.confidence, who: user.name, when: goalUpdates.publishedAt })
      .from(goalUpdates)
      .leftJoin(workspaceMembers, eq(workspaceMembers.id, goalUpdates.authorMemberId))
      .leftJoin(user, eq(user.id, workspaceMembers.userId))
      .where(eq(goalUpdates.goalId, goalId))
      .orderBy(desc(goalUpdates.publishedAt))
      .limit(12),
    db
      .select({ id: activities.id, kind: activities.kind, title: activities.title, who: user.name, when: activities.occurredAt, visibility: activities.visibility, teamId: activities.teamId })
      .from(recordLinks)
      .innerJoin(activities, eq(activities.id, recordLinks.toId))
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.fromId, goalId), eq(recordLinks.toType, GOAL_LINK.toType), isNotNull(recordLinks.confirmedAt)))
      .orderBy(asc(activities.occurredAt))
      .limit(60),
    db.select({ id: goalMilestones.id, title: goalMilestones.title, dueOn: goalMilestones.dueOn, doneAt: goalMilestones.doneAt }).from(goalMilestones).where(eq(goalMilestones.goalId, goalId)).orderBy(asc(goalMilestones.position)),
  ]);
  return {
    updates: updates.map((u) => ({ ...u, who: u.who ?? "Former member" })) as PacketUpdate[],
    work: work as PacketWork[],
    milestones: milestones.map((m) => ({ id: m.id, title: m.title, dueOn: m.dueOn, done: Boolean(m.doneAt) })) as PacketMilestone[],
  };
}

async function gated<T>(actor: Actor, u: AiUser, feature: string, run: () => Promise<{ value: T | null; model: string; inputTokens: number; outputTokens: number; reason?: string }>): Promise<{ value: T | null; model: string | null; message: string | null }> {
  if (!aiConfigured()) return { value: null, model: null, message: "AI isn't available on this deploy." };
  const gate = await aiGate(u);
  if (!gate.allowed) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature, model: null, status: "blocked", detail: gate.reason });
    return { value: null, model: null, message: gate.reason };
  }
  try {
    const r = await run();
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature, model: r.model, status: r.value ? "ok" : "rejected", inputTokens: r.inputTokens, outputTokens: r.outputTokens, detail: r.reason });
    return { value: r.value, model: r.model, message: r.value ? null : "The AI answer didn't pass our evidence check." };
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature, model: null, status: "error", detail: String(e).slice(0, 200) });
    return { value: null, model: null, message: "The AI service didn't respond." };
  }
}

// draftGoalUpdate ------------------------------------------------------------------------------

export type DraftResult = GoalDraft & { source: "ai" | "rules"; model: string | null; message: string | null };

/** An editable update draft from the goal's own journal (FR-097). Never published by itself. */
export async function draftGoalUpdate(actor: Actor, u: AiUser, goalId: string): Promise<DraftResult> {
  const { g, v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError("Only people who can post updates can draft one.");
  const pg = g as unknown as PacketGoal;
  const j = await journal(g.id);
  const link = (id: string) => `/w/${actor.workspaceSlug}/activity/${id}`;
  const since = j.updates[0]?.when ?? null;
  const fallback = (message: string | null): DraftResult => ({ ...fallbackDraft(pg, j.work, j.milestones, since, link), source: "rules", model: null, message: message ? `${message} This draft lists the linked work instead.` : null });
  if (!j.updates.length && !j.work.some((w) => safeForGoal(pg, w))) return fallback("There's no journal to draft from yet.");
  const packet = journalPacket(pg, j.updates, j.work.filter((w) => !since || w.when > since || j.work.length <= 10), j.milestones);
  const r = await gated(actor, u, "goal_draft", async () => {
    const res = await callModel({ system: DRAFT_SYSTEM, user: draftUser(packet, since ? since.toISOString().slice(0, 10) : null), maxTokens: 600, userId: u.id });
    const parsed = parseDraft(res.text, packet, (t) => link(t.id));
    return { value: parsed.ok ? parsed.value : null, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens, reason: parsed.ok ? undefined : parsed.reason };
  });
  if (!r.value) return fallback(r.message);
  // Progress only applies to manually measured goals; the rest derive it.
  return { ...r.value, progress: g.progressMode === "manual" ? r.value.progress : null, source: "ai", model: r.model, message: null };
}

// generateGoalJournalStory -----------------------------------------------------------------------

export type StoryView = {
  saved: { headline: string; paragraphs: { text: string; evidence: { type: string; id: string; label: string; href: string | null }[] }[]; model: string; generatedAt: Date; stale: boolean } | null;
  rules: string[];
  canGenerate: boolean;
};

export async function goalStory(actor: Actor, goalId: string): Promise<StoryView> {
  const { g, v, a } = await loadGoal(actor, goalId);
  const pg = g as unknown as PacketGoal;
  const db = getDb();
  const [j, [row]] = await Promise.all([journal(g.id), db.select().from(goalJournalStories).where(eq(goalJournalStories.goalId, g.id)).limit(1)]);
  const packet = journalPacket(pg, j.updates, j.work, j.milestones);
  const hash = createHash("sha256").update(storySignature(packet)).digest("hex");
  let saved: StoryView["saved"] = null;
  if (row) {
    // Evidence links resolve only to records this reader can see.
    const actIds = row.paragraphs.flatMap((p) => p.evidence.filter((e) => e.type === "activity").map((e) => e.id));
    const myTeams = (await db.select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)))).map((t) => t.id);
    const visible = actIds.length ? await db.select({ id: activities.id, title: activities.title }).from(activities).where(and(inArray(activities.id, actIds), visibleTo(actor, myTeams))) : [];
    const vis = new Map(visible.map((x) => [x.id, x.title]));
    const upd = new Map(j.updates.map((x) => [x.id, x.when.toISOString().slice(0, 10)]));
    const ms = new Map(j.milestones.map((x) => [x.id, x.title]));
    saved = {
      headline: row.headline,
      model: row.model,
      generatedAt: row.generatedAt,
      stale: row.inputHash !== hash,
      paragraphs: row.paragraphs.map((p) => ({
        text: p.text,
        evidence: p.evidence.flatMap((e): { type: string; id: string; label: string; href: string | null }[] =>
          e.type === "activity"
            ? vis.has(e.id)
              ? [{ ...e, label: vis.get(e.id)!, href: `/w/${actor.workspaceSlug}/activity/${e.id}` }]
              : []
            : e.type === "update"
              ? [{ ...e, label: upd.has(e.id) ? `Update ${upd.get(e.id)}` : "An earlier update", href: null }]
              : [{ ...e, label: ms.get(e.id) ? `Milestone: ${ms.get(e.id)}` : "A milestone", href: null }],
        ),
      })),
    };
  }
  return { saved, rules: rulesStory(pg, j.updates, j.work, j.milestones), canGenerate: v.canWrite && (j.updates.length > 0 || canUpdateGoal(v, a)) };
}

export async function generateGoalJournalStory(actor: Actor, u: AiUser, goalId: string): Promise<{ ok: boolean; message: string }> {
  const { g, v } = await loadGoal(actor, goalId);
  if (!v.canWrite) throw new ForbiddenError();
  const pg = g as unknown as PacketGoal;
  const j = await journal(g.id);
  if (!j.updates.length) return { ok: false, message: "Post the first update before writing the story." };
  const packet = journalPacket(pg, j.updates, j.work, j.milestones);
  const inputHash = createHash("sha256").update(storySignature(packet)).digest("hex");
  const [row] = await getDb().select({ inputHash: goalJournalStories.inputHash }).from(goalJournalStories).where(eq(goalJournalStories.goalId, g.id)).limit(1);
  if (row?.inputHash === inputHash) return { ok: true, message: "Nothing new in the journal, so no AI call was made." };
  const r = await gated(actor, u, "goal_story", async () => {
    const res = await callModel({ system: STORY_SYSTEM, user: storyUser(packet), maxTokens: 900, userId: u.id });
    const parsed = parseStory(res.text, packet);
    return { value: parsed.ok ? parsed.value : null, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens, reason: parsed.ok ? undefined : parsed.reason };
  });
  if (!r.value || !r.model) return { ok: false, message: `${r.message ?? "Not written."} The summary below is built from the journal.` };
  const values = { goalId: g.id, workspaceId: actor.workspaceId, headline: r.value.headline, paragraphs: r.value.paragraphs, model: r.model, inputHash, generatedAt: new Date() };
  await getDb().insert(goalJournalStories).values(values).onConflictDoUpdate({ target: goalJournalStories.goalId, set: values });
  return { ok: true, message: "Story written" };
}

// suggestRecordLinks -----------------------------------------------------------------------------

/**
 * Suggests work that supports the goal (FR-047). Suggestions are stored unconfirmed and only
 * become links when a person confirms them; dismissed ones are never offered again.
 */
export async function suggestRecordLinks(actor: Actor, u: AiUser, goalId: string): Promise<{ count: number; source: "ai" | "rules"; message: string | null }> {
  const { g, v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError("Only people who can post updates can link work.");
  const pg = g as unknown as PacketGoal;
  const db = getDb();
  const [existing, recent] = await Promise.all([
    db.select({ id: recordLinks.toId }).from(recordLinks).where(and(eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.fromId, g.id), eq(recordLinks.toType, GOAL_LINK.toType))),
    db
      .select({ id: activities.id, kind: activities.kind, title: activities.title, when: activities.occurredAt, visibility: activities.visibility, teamId: activities.teamId })
      .from(activities)
      .where(and(visibleTo(actor, [...v.teamIds]), gte(activities.occurredAt, new Date(Date.now() - 60 * 86_400_000))))
      .orderBy(desc(activities.occurredAt))
      .limit(120),
  ]);
  const taken = new Set(existing.map((e) => e.id));
  const candidates = recent.filter((c) => !taken.has(c.id) && safeForGoal(pg, c)).slice(0, 40);
  if (!candidates.length) return { count: 0, source: "rules", message: "No recent work to suggest. Everything from the last 60 days is linked, dismissed, or not visible to this goal's audience." };
  let picks: { id: string; reason: string }[];
  let source: "ai" | "rules" = "ai";
  let message: string | null = null;
  const { prompt, byRef } = linksUser(pg, candidates);
  const r = await gated(actor, u, "goal_links", async () => {
    const res = await callModel({ system: LINKS_SYSTEM, user: prompt, maxTokens: 500, userId: u.id });
    const parsed = parseLinks(res.text, byRef);
    return { value: parsed.ok ? parsed.value : null, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens, reason: parsed.ok ? undefined : parsed.reason };
  });
  if (r.value) picks = r.value;
  else {
    picks = keywordSuggestions(pg, candidates);
    source = "rules";
    message = `${r.message ?? ""} These suggestions share words with the goal.`.trim();
  }
  if (picks.length) {
    await db
      .insert(recordLinks)
      .values(picks.map((p) => ({ workspaceId: actor.workspaceId, ...GOAL_LINK, fromId: g.id, toId: p.id, suggestedBy: source, reason: p.reason.slice(0, 200), confirmedAt: null, createdBy: actor.userId })))
      .onConflictDoNothing();
  }
  return { count: picks.length, source, message: picks.length ? message : "Nothing in recent work looks related to this goal." };
}

export async function pendingSuggestions(actor: Actor, goalId: string): Promise<{ id: string; title: string; kind: string; when: Date; reason: string | null; source: string }[]> {
  const { g, v } = await loadGoal(actor, goalId);
  return getDb()
    .select({ id: activities.id, title: activities.title, kind: activities.kind, when: activities.occurredAt, reason: recordLinks.reason, source: recordLinks.suggestedBy })
    .from(recordLinks)
    .innerJoin(activities, eq(activities.id, recordLinks.toId))
    .where(and(eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.fromId, g.id), eq(recordLinks.toType, GOAL_LINK.toType), isNull(recordLinks.confirmedAt), inArray(recordLinks.suggestedBy, ["ai", "rules"]), visibleTo(actor, [...v.teamIds])))
    .orderBy(desc(activities.occurredAt))
    .then((rows) => rows.map((r) => ({ ...r, source: r.source ?? "rules" })));
}

/** Confirm turns a suggestion into a link; dismiss keeps it out of future suggestions. */
export async function decideSuggestion(actor: Actor, goalId: string, activityId: string, confirm: boolean): Promise<void> {
  if (confirm) return linkActivity(actor, goalId, activityId); // re-checks permission and visibility
  const { g, v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError();
  const res = await getDb()
    .update(recordLinks)
    .set({ suggestedBy: "dismissed" })
    .where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.fromType, GOAL_LINK.fromType), eq(recordLinks.fromId, g.id), eq(recordLinks.toType, GOAL_LINK.toType), eq(recordLinks.toId, activityId), isNull(recordLinks.confirmedAt)))
    .returning({ id: recordLinks.id });
  if (!res.length) throw new ServiceError("That suggestion is no longer pending.");
}
