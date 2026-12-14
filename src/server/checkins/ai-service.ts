import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { aiConfigured, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { getDb } from "@/server/db";
import { teamHighlights } from "@/server/db/schema";
import type { Actor } from "@/server/workspaces/service";
import { DRAFT_SYSTEM, draftUser, fallbackDraft, highlightPacket, HIGHLIGHTS_SYSTEM, highlightsUser, parseDraft, parseHighlights } from "./ai";
import { myRecentWork, teamDay } from "./service";

type AiUser = { id: string; isOwner: boolean };

export async function getHighlights(teamId: string, date: string) {
  const [row] = await getDb().select().from(teamHighlights).where(and(eq(teamHighlights.teamId, teamId), eq(teamHighlights.highlightDate, date))).limit(1);
  return row ?? null;
}

/** Generates Team highlights from the team's visible, submitted check-ins. Unchanged input reuses the saved ones. */
export async function generateHighlights(actor: Actor, user: AiUser, teamId: string, date: string, workspaceZone: string): Promise<{ ok: boolean; message: string }> {
  const day = await teamDay(actor, teamId, date, workspaceZone);
  if (!day || !day.team.myRole) return { ok: false, message: "Only team members can generate Team highlights." };
  const sources = day.people
    .filter((p) => p.checkin)
    .map((p) => ({
      id: p.checkin!.id,
      name: p.name,
      progress: p.checkin!.progress,
      plan: p.checkin!.plan,
      blockers: p.checkin!.blockers.map((b) => b.text),
      learning: p.checkin!.learning,
      answers: p.answers.map((a) => a.answer),
    }));
  if (sources.length === 0) return { ok: false, message: "Nobody has checked in yet today." };
  const packet = highlightPacket(sources);
  const inputHash = createHash("sha256").update(JSON.stringify(packet.entries.map((e) => e.data))).digest("hex");
  const saved = await getHighlights(teamId, date);
  if (saved?.inputHash === inputHash) return { ok: true, message: "No new check-ins since the last highlights." };
  if (!aiConfigured()) return { ok: false, message: "AI isn't available on this deploy." };
  const gate = await aiGate(user);
  if (!gate.allowed) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "highlights", model: null, status: "blocked", detail: gate.reason });
    return { ok: false, message: gate.reason };
  }
  try {
    const res = await callModel({ system: HIGHLIGHTS_SYSTEM, user: highlightsUser(day.team.name, packet), maxTokens: 500, userId: user.id });
    const parsed = parseHighlights(res.text, packet);
    await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "highlights", model: res.model, status: parsed.ok ? "ok" : "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens, detail: parsed.ok ? undefined : parsed.reason });
    if (!parsed.ok) return { ok: false, message: "The AI highlights didn't pass our evidence check. Read the check-ins below instead." };
    const values = { workspaceId: actor.workspaceId, teamId, highlightDate: date, points: parsed.points, model: res.model, inputHash, generatedAt: new Date() };
    await getDb().insert(teamHighlights).values(values).onConflictDoUpdate({ target: [teamHighlights.teamId, teamHighlights.highlightDate], set: values });
    return { ok: true, message: "Team highlights updated." };
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "highlights", model: null, status: "error", detail: String(e).slice(0, 200) });
    return { ok: false, message: "The AI service didn't respond. Try again in a minute." };
  }
}

/** "Draft from my work" (FR-019): an editable draft from the author's own non-private activity. */
export async function draftFromWork(actor: Actor, user: AiUser): Promise<{ progress: string; plan: string; source: "ai" | "rules"; message?: string }> {
  const items = await myRecentWork(actor);
  if (!items.length) return { progress: "", plan: "", source: "rules", message: "No logged work in the last 36 hours to draft from." };
  const fallback = (message: string) => ({ ...fallbackDraft(items), source: "rules" as const, message });
  if (!aiConfigured()) return fallback("AI isn't available, so this draft lists your logged work.");
  const gate = await aiGate(user);
  if (!gate.allowed) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "checkin_draft", model: null, status: "blocked", detail: gate.reason });
    return fallback(gate.reason);
  }
  try {
    const res = await callModel({ system: DRAFT_SYSTEM, user: draftUser(items), maxTokens: 400, userId: user.id });
    const draft = parseDraft(res.text);
    await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "checkin_draft", model: res.model, status: draft ? "ok" : "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens });
    return draft ? { ...draft, source: "ai" } : fallback("The AI draft wasn't usable, so this lists your logged work.");
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "checkin_draft", model: null, status: "error", detail: String(e).slice(0, 200) });
    return fallback("The AI service didn't respond, so this lists your logged work.");
  }
}
