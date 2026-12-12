"use server";

import { requireUser } from "@/server/auth/session";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";
import { refreshWorkspace } from "@/server/workspaces/action-helpers";
import { generateBrief, markBrief, type GenerateResult } from "./service";

const SCOPE = /^(me|team:[0-9a-f-]{36})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function resolve(slug: string) {
  const user = await requireUser();
  const ws = await getMemberWorkspace(slug, user.id);
  return ws ? { user, ws, actor: toActor(ws, user.id) } : null;
}

/** Generate or regenerate today's brief for a scope (FR-010). Reuses the saved brief when nothing changed. */
export async function generateBriefAction(slug: string, scopeKey: string): Promise<GenerateResult> {
  if (!SCOPE.test(scopeKey)) return { status: "fallback", message: "Unknown brief." };
  const ctx = await resolve(slug);
  if (!ctx) return { status: "fallback", message: "You're not a member of this workspace." };
  const result = await generateBrief(ctx.actor, { id: ctx.user.id, name: ctx.user.name, isOwner: ctx.user.instanceRole === "owner" }, ctx.ws, scopeKey);
  refreshWorkspace(slug);
  return result;
}

/** Marks a saved brief viewed, or done for today (60-second mode). */
export async function markBriefAction(slug: string, scopeKey: string, date: string, what: "viewed" | "done"): Promise<void> {
  if (!SCOPE.test(scopeKey) || !DATE.test(date) || (what !== "viewed" && what !== "done")) return;
  const ctx = await resolve(slug);
  if (!ctx) return;
  await markBrief(ctx.actor, scopeKey, date, what);
}
