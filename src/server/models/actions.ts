"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireOwner, requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { auditLogs, instanceSettings, user } from "@/server/db/schema";
import { availableModels, modelPolicy } from "@/server/ai/catalog";
import { modelLabel } from "@/server/ai/models";

export type ModelState = { ok?: boolean; message?: string; error?: string };

/** Anyone: picks the model for their own AI calls, within the owner's cost limit. Empty = the default. */
export async function saveMyModelAction(_prev: ModelState, fd: FormData): Promise<ModelState> {
  const me = await requireUser();
  const id = String(fd.get("model") ?? "").trim();
  if (id) {
    const [list, policy] = await Promise.all([availableModels(), modelPolicy()]);
    const m = list.find((x) => x.id === id);
    if (!m) return { error: "That model isn't offered on this instance any more. Pick another." };
    if (m.stars > policy.maxStars) return { error: `The owner allows models up to ${policy.maxStars} stars. Pick a lighter one.` };
  }
  await getDb().update(user).set({ aiModel: id || null, updatedAt: new Date() }).where(eq(user.id, me.id));
  revalidatePath("/w", "layout");
  return { ok: true, message: id ? `Your AI features now use ${modelLabel(id)}.` : "Your AI features now use the instance default." };
}

/** Owner: the default model and the most expensive model people may pick (1 to 5 stars). */
export async function saveModelPolicyAction(_prev: ModelState, fd: FormData): Promise<ModelState> {
  const owner = await requireOwner();
  const defaultModel = String(fd.get("defaultModel") ?? "").trim();
  const maxStars = Number(fd.get("maxStars"));
  if (!Number.isInteger(maxStars) || maxStars < 1 || maxStars > 5) return { error: "Choose 1 to 5 stars." };
  const m = (await availableModels()).find((x) => x.id === defaultModel);
  if (!m) return { error: "Choose a default model from the list." };
  if (m.stars > maxStars) return { error: "The default model costs more than the limit you chose. Raise the limit or pick a lighter default." };
  const db = getDb();
  const [row] = await db.select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1);
  const limits = { ...(row?.limits ?? { dailySignups: 2, totalSignups: 15, aiActionsPerUserPerDay: 30, monthlyAiCredits: 60 }), aiDefaultModel: defaultModel, aiMaxStars: maxStars };
  await db
    .insert(instanceSettings)
    .values({ id: 1, limits, updatedAt: new Date() })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { limits, updatedAt: new Date() } });
  await db.insert(auditLogs).values({ actorId: owner.id, action: "instance.ai_model.updated", targetType: "instance", targetId: "1", metadata: { defaultModel, maxStars } });
  revalidatePath("/admin");
  return { ok: true, message: `Default model is ${modelLabel(defaultModel)}; people can pick models up to ${maxStars} stars.` };
}
