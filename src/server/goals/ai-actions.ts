"use server";

import { requireUser } from "@/server/auth/session";
import { toActionError } from "@/server/errors";
import { refreshWorkspace } from "@/server/workspaces/action-helpers";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";
import { decideSuggestion, draftGoalUpdate, generateGoalJournalStory, suggestRecordLinks, type DraftResult } from "./ai-service";

const UUID = /^[0-9a-f-]{36}$/;

async function resolve(slug: string) {
  const user = await requireUser();
  const ws = await getMemberWorkspace(slug, user.id);
  if (!ws) return null;
  return { actor: toActor(ws, user.id), ai: { id: user.id, isOwner: user.instanceRole === "owner" } };
}

/** "Draft with AI" in the update editor. Returns text to edit; nothing is published. */
export async function draftGoalUpdateAction(slug: string, goalId: string): Promise<DraftResult | { error: string }> {
  if (!UUID.test(goalId)) return { error: "Unknown goal." };
  const ctx = await resolve(slug);
  if (!ctx) return { error: "You're not a member of this workspace." };
  try {
    return await draftGoalUpdate(ctx.actor, ctx.ai, goalId);
  } catch (e) {
    return { error: toActionError(e).error ?? "Couldn't draft an update." };
  }
}

export async function generateStoryAction(slug: string, goalId: string): Promise<{ ok: boolean; message: string }> {
  if (!UUID.test(goalId)) return { ok: false, message: "Unknown goal." };
  const ctx = await resolve(slug);
  if (!ctx) return { ok: false, message: "You're not a member of this workspace." };
  try {
    const r = await generateGoalJournalStory(ctx.actor, ctx.ai, goalId);
    refreshWorkspace(slug);
    return r;
  } catch (e) {
    return { ok: false, message: toActionError(e).error ?? "Couldn't write the story." };
  }
}

export async function suggestLinksAction(slug: string, goalId: string): Promise<{ ok: boolean; message: string }> {
  if (!UUID.test(goalId)) return { ok: false, message: "Unknown goal." };
  const ctx = await resolve(slug);
  if (!ctx) return { ok: false, message: "You're not a member of this workspace." };
  try {
    const r = await suggestRecordLinks(ctx.actor, ctx.ai, goalId);
    refreshWorkspace(slug);
    const base = r.count ? `${r.count} ${r.count === 1 ? "suggestion" : "suggestions"} to review.` : "";
    return { ok: r.count > 0, message: [base, r.message].filter(Boolean).join(" ") || "No suggestions." };
  } catch (e) {
    return { ok: false, message: toActionError(e).error ?? "Couldn't suggest links." };
  }
}

export async function decideSuggestionAction(slug: string, goalId: string, activityId: string, confirm: boolean): Promise<{ ok: boolean; message: string }> {
  if (!UUID.test(goalId) || !UUID.test(activityId)) return { ok: false, message: "Unknown suggestion." };
  const ctx = await resolve(slug);
  if (!ctx) return { ok: false, message: "You're not a member of this workspace." };
  try {
    await decideSuggestion(ctx.actor, goalId, activityId, confirm);
    refreshWorkspace(slug);
    return { ok: true, message: confirm ? "Linked" : "Dismissed" };
  } catch (e) {
    return { ok: false, message: toActionError(e).error ?? "Couldn't save that." };
  }
}
