import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, lt } from "drizzle-orm";
import { formatDate, zonedDate, zonedMidnight } from "@/lib/time";
import { briefData } from "@/server/activity/service";
import { aiConfigured, AiUnavailableError, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { getDb } from "@/server/db";
import { briefs, type SavedKeyPoint } from "@/server/db/schema";
import { getMyProfile } from "@/server/members/service";
import type { Actor } from "@/server/workspaces/service";
import { buildPacket, packetSignature, parseAiBrief, SYSTEM_PROMPT, userPrompt } from "./ai";
import { awayStart, buildBrief, buildTeamBrief, movedWindowStart, type Brief, type BriefItem } from "./rules";

export type BriefItemView = {
  id: string;
  kind: BriefItem["activity"]["kind"];
  title: string;
  meta: string;
  when: string;
  whenIso: string;
  reason: string;
  reviewed: boolean;
  isNew: boolean;
};

export type BriefSnapshot = {
  windowStart: string;
  timeZone: string;
  away: string | null;
  attention: BriefItemView[];
  moved: BriefItemView[];
  next: BriefItemView[];
  actions: BriefItemView[];
  pulse: Brief["pulse"];
};

export type Scope = { key: string; teamId: string | null; label: string };

export function todayIn(tz: string, now = new Date()): string {
  const d = zonedDate(now, tz);
  return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
}

/** Computes the live brief for a scope: window (or catch-up), visible records, ranked sections. */
export async function computeBrief(actor: Actor, workspace: { timezone: string; dateFormat: string }, scopeKey: string, now = new Date()) {
  const db = getDb();
  const profile = await getMyProfile(actor);
  const tz = profile?.timezone ?? workspace.timezone;
  const workingDays = profile?.workingHours?.days ?? [1, 2, 3, 4, 5];
  const today = todayIn(tz, now);
  const [lastViewed, previous] = await Promise.all([
    db
      .select({ briefDate: briefs.briefDate })
      .from(briefs)
      .where(and(eq(briefs.memberId, actor.memberId), eq(briefs.scopeKey, "me"), lt(briefs.briefDate, today), isNotNull(briefs.viewedAt)))
      .orderBy(desc(briefs.briefDate))
      .limit(1)
      .then((r) => r.find(Boolean)),
    db
      .select({ generatedAt: briefs.generatedAt })
      .from(briefs)
      .where(and(eq(briefs.memberId, actor.memberId), eq(briefs.scopeKey, scopeKey), lt(briefs.briefDate, today)))
      .orderBy(desc(briefs.briefDate))
      .limit(1),
  ]);
  const away = scopeKey === "me" ? awayStart(lastViewed?.briefDate ?? null, today, workingDays) : null;
  const windowStart = away ? zonedMidnight(Number(away.slice(0, 4)), Number(away.slice(5, 7)), Number(away.slice(8, 10)), tz) : movedWindowStart(now, tz, workingDays);
  const data = await briefData(actor, windowStart);
  const viewer = { memberId: actor.memberId, teamIds: new Set(data.teams.map((t) => t.id)) };
  const teamId = scopeKey.startsWith("team:") ? scopeKey.slice(5) : null;
  const team = teamId ? data.teams.find((t) => t.id === teamId) : null;
  if (teamId && !team) return null; // only teams the reader belongs to
  const input = { now, viewer, windowStart, activities: data.activities, states: data.states, myTeams: data.teams };
  const brief = team ? buildTeamBrief({ ...input, teamId: team.id, teamName: team.name }) : buildBrief(input);
  const newSince = previous[0]?.generatedAt ?? null;
  const dates = { format: workspace.dateFormat, timeZone: tz };
  const view = (i: BriefItem): BriefItemView => {
    const a = i.activity;
    const where = [a.teamName, a.projectName].filter(Boolean).join(" · ");
    return {
      id: a.id,
      kind: a.kind,
      title: a.title,
      meta: [a.actorMemberId === actor.memberId ? "You" : a.actorName, where].filter(Boolean).join(" · "),
      when: formatDate(a.occurredAt, dates.format, tz, { withTime: true }),
      whenIso: a.occurredAt.toISOString(),
      reason: i.reason,
      reviewed: i.reviewed,
      isNew: newSince !== null && a.occurredAt > newSince,
    };
  };
  const snapshot: BriefSnapshot = {
    windowStart: windowStart.toISOString(),
    timeZone: tz,
    away,
    attention: brief.attention.map(view),
    moved: brief.moved.map(view),
    next: brief.next.map(view),
    actions: brief.actions.map(view),
    pulse: brief.pulse,
  };
  const packet = buildPacket(brief);
  const inputHash = createHash("sha256").update(packetSignature(packet, scopeKey)).digest("hex");
  return { brief, snapshot, packet, inputHash, today, tz, dates, focus: data.focus, teams: data.teams, scope: { key: scopeKey, teamId, label: team?.name ?? "me" } };
}

export type SavedBrief = typeof briefs.$inferSelect;

export async function getSavedBrief(actor: Actor, scopeKey: string, date: string): Promise<SavedBrief | null> {
  const [row] = await getDb()
    .select()
    .from(briefs)
    .where(and(eq(briefs.memberId, actor.memberId), eq(briefs.scopeKey, scopeKey), eq(briefs.briefDate, date)))
    .limit(1);
  return row ?? null;
}

export async function briefHistory(actor: Actor, scopeKey: string): Promise<{ briefDate: string; source: string }[]> {
  return getDb()
    .select({ briefDate: briefs.briefDate, source: briefs.source })
    .from(briefs)
    .where(and(eq(briefs.memberId, actor.memberId), eq(briefs.scopeKey, scopeKey)))
    .orderBy(desc(briefs.briefDate))
    .limit(14);
}

export type GenerateResult = { status: "generated" | "unchanged" | "fallback"; message?: string };

/**
 * Generates (or refreshes) today's saved brief for a scope (FR-008, FR-010). Unchanged input
 * reuses the saved brief without an AI call. Blocked, failed, or rejected AI falls back to the
 * rules-based headline, and the reason is saved and shown.
 */
export async function generateBrief(
  actor: Actor,
  user: { id: string; name: string; isOwner: boolean },
  workspace: { timezone: string; dateFormat: string },
  scopeKey: string,
): Promise<GenerateResult> {
  const live = await computeBrief(actor, workspace, scopeKey);
  if (!live) return { status: "fallback", message: "You can only see briefs for teams you're on." };
  const saved = await getSavedBrief(actor, scopeKey, live.today);
  if (saved && saved.inputHash === live.inputHash && (saved.source === "ai" || live.packet.entries.length === 0)) {
    return { status: "unchanged", message: "Nothing new since the last summary, so no AI call was made." };
  }

  let headline = live.brief.headline;
  let keyPoints: SavedKeyPoint[] = rulesKeyPoints(live.brief);
  let source: "ai" | "rules" = "rules";
  let model: string | null = null;
  let fallbackReason: string | null = null;

  if (live.packet.entries.length === 0) {
    fallbackReason = null; // nothing to summarise; the rules headline says so
  } else if (!aiConfigured()) {
    fallbackReason = "AI isn't available on this deploy, so this summary was built from your records.";
  } else {
    const gate = await aiGate(user);
    if (!gate.allowed) {
      fallbackReason = gate.reason;
      await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "brief", model: null, status: "blocked", detail: gate.reason });
    } else {
      try {
        const res = await callModel({ system: SYSTEM_PROMPT, user: userPrompt(user.name, live.scope.teamId ? `team ${live.scope.label}` : "personal", live.packet), maxTokens: 500, userId: user.id });
        const parsed = parseAiBrief(res.text, live.packet);
        model = res.model;
        if (parsed.ok) {
          headline = parsed.value.headline;
          keyPoints = parsed.value.keyPoints;
          source = "ai";
          await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "brief", model: res.model, status: "ok", inputTokens: res.inputTokens, outputTokens: res.outputTokens });
        } else {
          fallbackReason = "The AI summary didn't pass our evidence check, so this one was built from your records.";
          await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "brief", model: res.model, status: "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens, detail: parsed.reason });
        }
      } catch (e) {
        fallbackReason = "The AI service didn't respond, so this summary was built from your records.";
        await recordUsage({ workspaceId: actor.workspaceId, userId: user.id, feature: "brief", model, status: "error", detail: e instanceof AiUnavailableError ? e.message : String(e).slice(0, 200) });
      }
    }
  }

  const values = {
    workspaceId: actor.workspaceId,
    memberId: actor.memberId,
    scopeKey,
    briefDate: live.today,
    headline,
    keyPoints,
    snapshot: live.snapshot as unknown as Record<string, unknown>,
    inputHash: live.inputHash,
    source,
    model,
    fallbackReason,
    generatedAt: new Date(),
  };
  await getDb()
    .insert(briefs)
    .values(values)
    .onConflictDoUpdate({ target: [briefs.memberId, briefs.scopeKey, briefs.briefDate], set: values });
  return source === "ai" ? { status: "generated" } : { status: "fallback", message: fallbackReason ?? undefined };
}

function rulesKeyPoints(b: Brief): SavedKeyPoint[] {
  const first = [b.attention[0], b.moved[0], b.actions[0], b.next[0], b.moved[1]].filter(Boolean) as BriefItem[];
  return b.keyPoints.map((text, i) => ({ text, evidenceIds: first[i] ? [first[i].activity.id] : [] }));
}

export async function markBrief(actor: Actor, scopeKey: string, date: string, what: "viewed" | "done"): Promise<void> {
  const now = new Date();
  await getDb()
    .update(briefs)
    .set(what === "viewed" ? { viewedAt: now } : { doneAt: now, viewedAt: now })
    .where(and(eq(briefs.memberId, actor.memberId), eq(briefs.scopeKey, scopeKey), eq(briefs.briefDate, date)));
}
