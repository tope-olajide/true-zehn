"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { toActionError } from "@/server/errors";
import { issueResetLink } from "./reset-links";
import { getDb } from "@/server/db";
import { auditLogs, instanceSettings } from "@/server/db/schema";
import { requireOwner } from "@/server/auth/session";
import { writeFlags } from "@/server/platform/flags";
import { runAllProbes, type ProbeResult } from "@/server/platform/probes";

export type HealthState = { results?: ProbeResult[]; ranAt?: string; error?: string };

/** Owner-triggered platform checks (database, Blobs, optional AI Gateway call). */
export async function runHealthChecksAction(_prev: HealthState, formData: FormData): Promise<HealthState> {
  await requireOwner();
  const includeAi = formData.get("ai") === "on";
  const results = await runAllProbes({ ai: includeAi });
  return { results, ranAt: new Date().toISOString() };
}

export type LimitsState = { error?: string; saved?: boolean; fieldErrors?: Record<string, string> };

const limitsSchema = z.object({
  dailySignups: z.coerce.number().int().min(0, "Use 0 or more.").max(100, "Use 100 or fewer."),
  totalSignups: z.coerce.number().int().min(0, "Use 0 or more.").max(1000, "Use 1000 or fewer."),
});

export async function saveSignupLimitsAction(_prev: LimitsState, formData: FormData): Promise<LimitsState> {
  const owner = await requireOwner();
  const parsed = limitsSchema.safeParse({ dailySignups: formData.get("dailySignups"), totalSignups: formData.get("totalSignups") });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors };
  }
  const db = getDb();
  const [row] = await db.select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1);
  const limits = { ...(row?.limits ?? { aiActionsPerUserPerDay: 30, monthlyAiCredits: 60 }), ...parsed.data };
  await db
    .insert(instanceSettings)
    .values({ id: 1, limits, updatedAt: new Date() })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { limits, updatedAt: new Date() } });
  await db.insert(auditLogs).values({ actorId: owner.id, action: "instance.limits.updated", targetType: "instance", targetId: "1", metadata: parsed.data });
  revalidatePath("/admin");
  return { saved: true };
}

export async function setLowPowerAction(formData: FormData): Promise<void> {
  const owner = await requireOwner();
  const on = formData.get("lowPower") === "on";
  await writeFlags({ lowPower: on });
  await getDb()
    .insert(auditLogs)
    .values({ actorId: owner.id, action: on ? "instance.low_power.on" : "instance.low_power.off", targetType: "instance", targetId: "1" });
  revalidatePath("/admin");
}

export type ResetLinkState = { error?: string; fieldErrors?: Record<string, string>; link?: string; forUser?: string; values?: Record<string, string> };

/** Owner issues a one-time reset link for a username (FR-092). The link is shown once. */
export async function issueResetLinkAction(_prev: ResetLinkState, formData: FormData): Promise<ResetLinkState> {
  const owner = await requireOwner();
  const username = String(formData.get("username") ?? "").trim();
  if (!username) return { fieldErrors: { username: "Enter a username." } };
  try {
    const { token, name, username: u } = await issueResetLink(owner.id, username);
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    const proto = h.get("x-forwarded-proto") ?? "https";
    revalidatePath("/admin");
    return { link: `${host ? `${proto}://${host}` : ""}/reset/${token}`, forUser: `${name} (@${u})` };
  } catch (e) {
    return toActionError(e, { username });
  }
}

const aiLimitsSchema = z.object({
  aiActionsPerUserPerDay: z.coerce.number().int().min(0, "Use 0 or more.").max(500, "Use 500 or fewer."),
  monthlyAiCredits: z.coerce.number().min(0, "Use 0 or more.").max(300, "The Free plan has 300 credits a month."),
});

/** Owner sets the per-person daily AI cap and the monthly AI credit budget (FR-090). */
export async function saveAiLimitsAction(_prev: LimitsState, formData: FormData): Promise<LimitsState> {
  const owner = await requireOwner();
  const parsed = aiLimitsSchema.safeParse({ aiActionsPerUserPerDay: formData.get("aiActionsPerUserPerDay"), monthlyAiCredits: formData.get("monthlyAiCredits") });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors };
  }
  const db = getDb();
  const [row] = await db.select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1);
  const limits = { ...(row?.limits ?? { dailySignups: 2, totalSignups: 15 }), ...parsed.data } as typeof instanceSettings.$inferInsert.limits & object;
  await db
    .insert(instanceSettings)
    .values({ id: 1, limits, updatedAt: new Date() })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { limits, updatedAt: new Date() } });
  await db.insert(auditLogs).values({ actorId: owner.id, action: "instance.ai_limits.updated", targetType: "instance", targetId: "1", metadata: parsed.data });
  revalidatePath("/admin");
  return { saved: true };
}
