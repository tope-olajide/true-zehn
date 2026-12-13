/**
 * Connector webhook path in Blobs (Tasks 30 and 31), function-safe. App secrets, per-connection
 * webhook secrets (Asana handshakes, the Notion verification token) and the delivery buffer live in
 * Blobs, so a webhook never wakes the database.
 */
import { getStore } from "@netlify/blobs";
import { decrypt, encrypt } from "../github/crypto";
import { contextStoreName } from "../platform/context";
import type { AppId, ProviderId } from "./types";

const secrets = () => getStore({ name: contextStoreName("integration-secrets"), consistency: "strong" });
const buffer = () => getStore({ name: contextStoreName("connector-buffer"), consistency: "strong" });

function withTimeout<T>(p: Promise<T>, fallback: T, ms = 5000): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** list() before get(): a missing-key get can hang inside the Next.js runtime (platform-verification #10). */
async function safeGet(store: ReturnType<typeof getStore>, key: string): Promise<string | null> {
  const listed = await withTimeout(store.list({ prefix: key }), { blobs: [], directories: [] });
  if (!listed.blobs.some((b) => b.key === key)) return null;
  return withTimeout(store.get(key, { type: "text" }) as Promise<string | null>, null);
}

const cache = new Map<string, { v: string | null; at: number }>();

async function readSecret(key: string): Promise<string | null> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < 300_000) return c.v;
  const raw = await safeGet(secrets(), key);
  const v = raw ? decrypt(raw) : null;
  cache.set(key, { v, at: Date.now() });
  return v;
}

async function writeSecret(key: string, value: string | null): Promise<void> {
  if (value === null) await withTimeout(secrets().delete(key), undefined);
  else await secrets().set(key, encrypt(value));
  cache.delete(key);
}

/** The secret a provider signs app-wide webhooks with (Atlassian: the client secret). */
export const appWebhookSecret = (app: AppId) => readSecret(`connector-app/${app}`);
export const saveAppWebhookSecret = (app: AppId, v: string | null) => writeSecret(`connector-app/${app}`, v);

export const connectionSecret = (key: string) => readSecret(`connector/${key}`);
export const saveConnectionSecret = (key: string, v: string | null) => writeSecret(`connector/${key}`, v);

/** TrueZehn is about to create a webhook that will send a handshake to this key (valid 2 minutes). */
export async function expectHandshake(key: string): Promise<void> {
  await secrets().set(`connector-expect/${key}`, String(Date.now()));
}

/**
 * Stores a handshake secret only if none exists yet and, for keys TrueZehn asked for, only within
 * two minutes of asking. `requireExpect` is false for Notion, where the owner adds the subscription.
 */
export async function acceptHandshake(key: string, value: string, requireExpect: boolean): Promise<boolean> {
  if (await connectionSecret(key)) return false;
  if (requireExpect) {
    const s = secrets();
    const at = await safeGet(s, `connector-expect/${key}`);
    if (!at || Date.now() - Number(at) > 120_000) return false;
    await withTimeout(s.delete(`connector-expect/${key}`), undefined);
  }
  await saveConnectionSecret(key, value);
  return true;
}

export type BufferedEvent = { accountId: string | null; receivedAt: string; payload: Record<string, unknown> };
const DELIVERY = /^[A-Za-z0-9_-]{8,80}$/;

export async function bufferEvent(provider: ProviderId, deliveryId: string, d: BufferedEvent): Promise<void> {
  if (!DELIVERY.test(deliveryId)) throw new Error("Bad delivery id");
  await buffer().setJSON(`${provider}/d/${deliveryId}`, d);
}

export async function listEvents(provider: ProviderId, limit = 200): Promise<{ key: string; event: BufferedEvent }[]> {
  const s = buffer();
  const { blobs } = await withTimeout(s.list({ prefix: `${provider}/d/` }), { blobs: [], directories: [] }, 10_000);
  const out: { key: string; event: BufferedEvent }[] = [];
  for (const b of blobs.slice(0, limit)) {
    const raw = await withTimeout(s.get(b.key, { type: "text" }) as Promise<string | null>, null);
    if (raw) out.push({ key: b.key, event: JSON.parse(raw) as BufferedEvent });
  }
  return out;
}

export async function removeEvents(keys: string[]): Promise<void> {
  const s = buffer();
  await Promise.all(keys.map((k) => s.delete(k)));
}

export async function claimFlush(provider: ProviderId, windowMs = 90_000): Promise<boolean> {
  const s = buffer();
  const key = `${provider}/flush-scheduled`;
  const raw = await safeGet(s, key);
  if (raw && Date.now() - Number(raw) < windowMs) return false;
  await s.set(key, String(Date.now()));
  return true;
}
