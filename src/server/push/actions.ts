"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/server/audit";
import { requireOwner, requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { generatePushKeys, pushKeys, pushToUser, removePushKeys, removeSubscription, saveSubscription } from "./send";

export async function generatePushKeysAction(): Promise<{ ok: boolean }> {
  const owner = await requireOwner();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  await generatePushKeys(`${host.startsWith("localhost") ? "http" : "https"}://${host}`, owner.id);
  await audit(getDb(), { actorId: owner.id, action: "instance.push.keys_generated", targetType: "instance", targetId: "1" });
  revalidatePath("/admin");
  return { ok: true };
}

export async function removePushKeysAction(): Promise<{ ok: boolean }> {
  const owner = await requireOwner();
  await removePushKeys();
  await audit(getDb(), { actorId: owner.id, action: "instance.push.keys_removed", targetType: "instance", targetId: "1" });
  revalidatePath("/admin");
  return { ok: true };
}

/** The public VAPID key a browser needs to subscribe, or null when push isn't set up. */
export async function pushPublicKeyAction(): Promise<string | null> {
  await requireUser();
  return (await pushKeys())?.publicKey ?? null;
}

const subSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});

export async function subscribeAction(raw: unknown, label: string): Promise<{ ok: boolean; error?: string }> {
  const me = await requireUser();
  const parsed = subSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "The browser sent an invalid subscription." };
  await saveSubscription(me.id, { endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth, label: label.slice(0, 60) || "This browser" });
  return { ok: true };
}

export async function unsubscribeAction(id: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  if (/^[0-9a-f-]{36}$/.test(id)) await removeSubscription(me.id, id);
  return { ok: true };
}

export async function testPushAction(path: string): Promise<{ ok: boolean; message: string }> {
  const me = await requireUser();
  const url = path.startsWith("/") && !path.startsWith("//") ? path : "/app";
  const r = await pushToUser(me.id, { title: "Test from TrueZehn", body: "Push works on this device.", url, tag: `test-${Date.now()}` });
  return r.sent ? { ok: true, message: `Sent to ${r.sent} ${r.sent === 1 ? "device" : "devices"}.` } : { ok: false, message: r.reason ?? "Nothing was sent." };
}
