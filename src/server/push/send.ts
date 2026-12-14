/**
 * Browser push (FR-085, FR-086, FR-088). VAPID keys live encrypted in integration_apps
 * (provider "webpush"). Function-safe: relative imports only.
 */
import { and, eq, sql } from "drizzle-orm";
import * as webpush from "web-push";
import { getDb } from "../db";
import { integrationApps, pushSubscriptions } from "../db/schema";
import { decrypt, encrypt } from "../github/crypto";

export type PushPayload = { title: string; body?: string | null; url: string; tag?: string };
type Keys = { publicKey: string; privateKey: string; subject: string };

let cached: { keys: Keys | null; at: number } | null = null;

export async function pushKeys(): Promise<Keys | null> {
  if (cached && Date.now() - cached.at < 300_000) return cached.keys;
  const [row] = await getDb().select().from(integrationApps).where(eq(integrationApps.provider, "webpush")).limit(1);
  const keys = row ? ({ publicKey: row.appId, ...JSON.parse(decrypt(row.secrets)) } as Keys) : null;
  cached = { keys, at: Date.now() };
  return keys;
}

/** Owner: generates the instance's VAPID key pair (once; regenerating invalidates every device). */
export async function generatePushKeys(subject: string, ownerId: string): Promise<string> {
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  const values = { provider: "webpush", appId: publicKey, slug: "vapid", name: "Browser push", htmlUrl: subject, secrets: encrypt(JSON.stringify({ privateKey, subject })), createdBy: ownerId, createdAt: new Date() };
  await getDb().insert(integrationApps).values(values).onConflictDoUpdate({ target: integrationApps.provider, set: values });
  await getDb().delete(pushSubscriptions); // old subscriptions were made with the old public key
  cached = null;
  return publicKey;
}

export async function removePushKeys(): Promise<void> {
  await getDb().delete(integrationApps).where(eq(integrationApps.provider, "webpush"));
  await getDb().delete(pushSubscriptions);
  cached = null;
}

/** Whether push can reach this person: keys configured and at least one device subscribed. */
export async function pushReady(userId: string): Promise<boolean> {
  if (!(await pushKeys())) return false;
  const [r] = await getDb().select({ n: sql<number>`count(*)::int` }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  return r.n > 0;
}

/** 404/410: the browser dropped the subscription. After 5 failures in a row, give up on the device. */
export function classifyPushError(status: number | undefined, failuresSoFar: number): "remove" | "keep" {
  return status === 404 || status === 410 || failuresSoFar >= 4 ? "remove" : "keep";
}

export type PushOutcome = { sent: number; removed: number; failed: number; reason: string | null };

/**
 * Sends to every device of a user. 404/410 mean the browser dropped the subscription: it's
 * deleted. Other errors count as failures; after 5 in a row the device is removed too.
 */
export async function pushToUser(userId: string, payload: PushPayload): Promise<PushOutcome> {
  const keys = await pushKeys();
  if (!keys) return { sent: 0, removed: 0, failed: 0, reason: "Push isn't set up on this instance" };
  const db = getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  if (!subs.length) return { sent: 0, removed: 0, failed: 0, reason: "No devices with push turned on" };
  const out: PushOutcome = { sent: 0, removed: 0, failed: 0, reason: null };
  const body = JSON.stringify({ title: payload.title.slice(0, 120), body: payload.body?.slice(0, 240) ?? "", url: payload.url, tag: payload.tag });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: { subject: keys.subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: 4 * 3600,
          timeout: 10_000,
        });
        out.sent++;
        await db.update(pushSubscriptions).set({ failures: 0, lastSuccessAt: new Date(), lastError: null }).where(eq(pushSubscriptions.id, s.id));
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (classifyPushError(status, s.failures) === "remove") {
          out.removed++;
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        } else {
          out.failed++;
          out.reason = `Push service answered ${status ?? "with an error"}`;
          await db.update(pushSubscriptions).set({ failures: s.failures + 1, lastError: String(status ?? (e as Error).message).slice(0, 120) }).where(eq(pushSubscriptions.id, s.id));
        }
      }
    }),
  );
  if (!out.sent && out.removed && !out.failed) out.reason = "The browser turned push off for this device";
  return out;
}

export async function saveSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string; label: string }): Promise<void> {
  await getDb()
    .insert(pushSubscriptions)
    .values({ userId, ...sub })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: sub.p256dh, auth: sub.auth, label: sub.label, failures: 0, lastError: null } });
}

export async function removeSubscription(userId: string, id: string): Promise<void> {
  await getDb().delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.id, id)));
}

export async function listSubscriptions(userId: string) {
  return getDb()
    .select({ id: pushSubscriptions.id, label: pushSubscriptions.label, createdAt: pushSubscriptions.createdAt, lastSuccessAt: pushSubscriptions.lastSuccessAt, lastError: pushSubscriptions.lastError })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
}

export async function pushAppStatus(): Promise<{ createdAt: Date } | null> {
  const [r] = await getDb().select({ createdAt: integrationApps.createdAt }).from(integrationApps).where(eq(integrationApps.provider, "webpush")).limit(1);
  return r ?? null;
}
