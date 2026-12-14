import "server-only";
import { and, count, desc, eq, gte, inArray, sum } from "drizzle-orm";
import { getDb } from "@/server/db";
import { aiUsage, instanceSettings } from "@/server/db/schema";
import { readFlags } from "@/server/platform/flags";
import { utcDayStart } from "@/server/auth/rules";
import { estimateCredits } from "@/server/brief/ai";
import { priceOf } from "./catalog";

/** Owner diagnostics: the last AI calls that weren't used (rejected, failed or blocked) and why. */
export async function recentAiProblems(limit = 8) {
  return getDb()
    .select({ at: aiUsage.createdAt, feature: aiUsage.feature, model: aiUsage.model, status: aiUsage.status, detail: aiUsage.detail })
    .from(aiUsage)
    .where(inArray(aiUsage.status, ["rejected", "error", "blocked"]))
    .orderBy(desc(aiUsage.createdAt))
    .limit(limit);
}

export type AiLimits = { aiActionsPerUserPerDay: number; monthlyAiCredits: number };
const DEFAULTS: AiLimits = { aiActionsPerUserPerDay: 30, monthlyAiCredits: 60 };

export async function readAiLimits(): Promise<AiLimits> {
  const [row] = await getDb().select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1);
  return { ...DEFAULTS, ...(row?.limits ?? {}) };
}

function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export type Gate = { allowed: true } | { allowed: false; reason: string };

/**
 * Cost controls (FR-090), checked before every AI call: low-power mode (owner only), the per-person
 * daily cap, and the instance's monthly AI credit budget.
 */
export async function aiGate(user: { id: string; isOwner: boolean }, now = new Date()): Promise<Gate> {
  if ((await readFlags()).lowPower && !user.isOwner) return { allowed: false, reason: "AI is paused while the instance is in low-power mode." };
  const db = getDb();
  const [limits, [today], [month]] = await Promise.all([
    readAiLimits(),
    db
      .select({ n: count() })
      .from(aiUsage)
      .where(and(eq(aiUsage.userId, user.id), eq(aiUsage.status, "ok"), gte(aiUsage.createdAt, utcDayStart(now)))),
    db.select({ credits: sum(aiUsage.estCredits) }).from(aiUsage).where(gte(aiUsage.createdAt, monthStart(now))),
  ]);
  if (today.n >= limits.aiActionsPerUserPerDay) return { allowed: false, reason: `You've used today's ${limits.aiActionsPerUserPerDay} AI actions. They reset at midnight UTC.` };
  if (Number(month.credits ?? 0) >= limits.monthlyAiCredits) return { allowed: false, reason: "This month's AI budget is used up. The owner can raise it in Admin." };
  return { allowed: true };
}

export async function recordUsage(entry: {
  workspaceId: string;
  userId: string;
  feature: string;
  model: string | null;
  status: "ok" | "error" | "rejected" | "skipped" | "blocked";
  inputTokens?: number;
  outputTokens?: number;
  detail?: string;
}): Promise<void> {
  const price = entry.model && (entry.inputTokens || entry.outputTokens) ? await priceOf(entry.model) : { input: 1, output: 5 };
  const credits = estimateCredits(entry.inputTokens ?? 0, entry.outputTokens ?? 0, price.input, price.output);
  await getDb()
    .insert(aiUsage)
    .values({ ...entry, inputTokens: entry.inputTokens ?? 0, outputTokens: entry.outputTokens ?? 0, estCredits: credits.toFixed(4), detail: entry.detail?.slice(0, 300) });
}

export type UsageSummary = {
  monthCredits: number;
  monthCalls: number;
  todayCalls: number;
  byStatus: Record<string, number>;
  limits: AiLimits;
};

export async function usageSummary(now = new Date()): Promise<UsageSummary> {
  const db = getDb();
  const [limits, [month], [today], statuses] = await Promise.all([
    readAiLimits(),
    db.select({ credits: sum(aiUsage.estCredits), n: count() }).from(aiUsage).where(and(gte(aiUsage.createdAt, monthStart(now)), eq(aiUsage.status, "ok"))),
    db.select({ n: count() }).from(aiUsage).where(and(gte(aiUsage.createdAt, utcDayStart(now)), eq(aiUsage.status, "ok"))),
    db
      .select({ status: aiUsage.status, n: count() })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, monthStart(now)))
      .groupBy(aiUsage.status),
  ]);
  return {
    monthCredits: Number(month.credits ?? 0),
    monthCalls: month.n,
    todayCalls: today.n,
    byStatus: Object.fromEntries(statuses.map((s) => [s.status, s.n])),
    limits,
  };
}
