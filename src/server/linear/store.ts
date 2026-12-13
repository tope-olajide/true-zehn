/**
 * Linear webhook path in Blobs (Task 29), function-safe. The webhook secret and the delivery buffer
 * live in Blobs, so a webhook never wakes the database; one delayed flush processes the batch.
 */
import { getStore } from "@netlify/blobs";
import { decrypt, encrypt } from "../github/crypto";
import { contextStoreName } from "../platform/context";

const secrets = () => getStore({ name: contextStoreName("integration-secrets"), consistency: "strong" });
const buffer = () => getStore({ name: contextStoreName("linear-buffer"), consistency: "strong" });

function withTimeout<T>(p: Promise<T>, fallback: T, ms = 5000): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** list() before get(): a missing-key get can hang inside the Next.js runtime (platform-verification #10). */
async function safeGet(store: ReturnType<typeof getStore>, key: string): Promise<string | null> {
  const listed = await withTimeout(store.list({ prefix: key }), { blobs: [], directories: [] });
  if (!listed.blobs.some((b) => b.key === key)) return null;
  return withTimeout(store.get(key, { type: "text" }) as Promise<string | null>, null);
}

let cached: { value: string; at: number } | null = null;

export async function saveLinearWebhookSecret(secret: string): Promise<void> {
  await secrets().set("linear-webhook", encrypt(secret));
  cached = null;
}

export async function deleteLinearWebhookSecret(): Promise<void> {
  await withTimeout(secrets().delete("linear-webhook"), undefined);
  cached = null;
}

export async function readLinearWebhookSecret(): Promise<string | null> {
  if (cached && Date.now() - cached.at < 300_000) return cached.value;
  const raw = await safeGet(secrets(), "linear-webhook");
  if (!raw) return null;
  cached = { value: decrypt(raw), at: Date.now() };
  return cached.value;
}

export type BufferedLinear = { organizationId: string | null; receivedAt: string; payload: Record<string, unknown> };
const DELIVERY = /^[0-9a-f-]{36}$/i;

export async function bufferLinear(deliveryId: string, d: BufferedLinear): Promise<void> {
  if (!DELIVERY.test(deliveryId)) throw new Error("Bad delivery id");
  await buffer().setJSON(`d/${deliveryId}`, d);
}

export async function listLinearBuffered(limit = 200): Promise<{ key: string; delivery: BufferedLinear }[]> {
  const s = buffer();
  const { blobs } = await withTimeout(s.list({ prefix: "d/" }), { blobs: [], directories: [] }, 10_000);
  const out: { key: string; delivery: BufferedLinear }[] = [];
  for (const b of blobs.slice(0, limit)) {
    const raw = await withTimeout(s.get(b.key, { type: "text" }) as Promise<string | null>, null);
    if (raw) out.push({ key: b.key, delivery: JSON.parse(raw) as BufferedLinear });
  }
  return out;
}

export async function removeLinearBuffered(keys: string[]): Promise<void> {
  const s = buffer();
  await Promise.all(keys.map((k) => s.delete(k)));
}

export async function claimLinearFlushSlot(windowMs = 90_000): Promise<boolean> {
  const s = buffer();
  const raw = await safeGet(s, "flush-scheduled");
  if (raw && Date.now() - Number(raw) < windowMs) return false;
  await s.set("flush-scheduled", String(Date.now()));
  return true;
}
