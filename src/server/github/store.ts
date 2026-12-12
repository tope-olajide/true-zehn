/**
 * Blobs-backed pieces of the GitHub integration, so the webhook path never touches the database:
 * the encrypted webhook secret, the delivery buffer, and a "flush scheduled" marker.
 */
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "../platform/context";
import { decrypt, encrypt } from "./crypto";

const secrets = () => getStore({ name: contextStoreName("integration-secrets"), consistency: "strong" });
const buffer = () => getStore({ name: contextStoreName("github-buffer"), consistency: "strong" });

function withTimeout<T>(p: Promise<T>, fallback: T, ms = 5000): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** Reads a key only after list() shows it exists (a missing-key get can hang in some runtimes). */
async function safeGet(store: ReturnType<typeof getStore>, key: string): Promise<string | null> {
  const listed = await withTimeout(store.list({ prefix: key }), { blobs: [], directories: [] });
  if (!listed.blobs.some((b) => b.key === key)) return null;
  return withTimeout(store.get(key, { type: "text" }) as Promise<string | null>, null);
}

let cachedSecret: { value: string; at: number } | null = null;

export async function saveWebhookSecret(secret: string): Promise<void> {
  await secrets().set("github-webhook", encrypt(secret));
  cachedSecret = null;
}

export async function deleteWebhookSecret(): Promise<void> {
  await secrets().delete("github-webhook");
  cachedSecret = null;
}

/** The webhook secret, cached in memory for 5 minutes per function instance. */
export async function readWebhookSecret(): Promise<string | null> {
  if (cachedSecret && Date.now() - cachedSecret.at < 300_000) return cachedSecret.value;
  const raw = await safeGet(secrets(), "github-webhook");
  if (!raw) return null;
  cachedSecret = { value: decrypt(raw), at: Date.now() };
  return cachedSecret.value;
}

export type BufferedDelivery = { event: string; installationId: string | null; receivedAt: string; payload: Record<string, unknown> };

const DELIVERY = /^[0-9a-f-]{36}$/i;

/** Buffers one delivery under its GitHub delivery ID: a redelivery overwrites instead of duplicating. */
export async function bufferDelivery(deliveryId: string, d: BufferedDelivery): Promise<void> {
  if (!DELIVERY.test(deliveryId)) throw new Error("Bad delivery id");
  await buffer().setJSON(`d/${deliveryId}`, d);
}

export async function listBuffered(limit = 200): Promise<{ key: string; delivery: BufferedDelivery }[]> {
  const s = buffer();
  const { blobs } = await withTimeout(s.list({ prefix: "d/" }), { blobs: [], directories: [] }, 10_000);
  const out: { key: string; delivery: BufferedDelivery }[] = [];
  for (const b of blobs.slice(0, limit)) {
    const raw = await withTimeout(s.get(b.key, { type: "text" }) as Promise<string | null>, null);
    if (raw) out.push({ key: b.key, delivery: JSON.parse(raw) as BufferedDelivery });
  }
  return out;
}

export async function removeBuffered(keys: string[]): Promise<void> {
  const s = buffer();
  await Promise.all(keys.map((k) => s.delete(k)));
}

/** True when a flush was scheduled in the last `windowMs`; marks one as scheduled otherwise. */
export async function claimFlushSlot(windowMs = 90_000): Promise<boolean> {
  const s = buffer();
  const raw = await safeGet(s, "flush-scheduled");
  if (raw && Date.now() - Number(raw) < windowMs) return false;
  await s.set("flush-scheduled", String(Date.now()));
  return true;
}
