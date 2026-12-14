/** Blobs token index and request buffer for agents, so agent calls don't wake the database. */
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "../platform/context";
import type { TokenEntry } from "./rules";

const index = () => getStore({ name: contextStoreName("agent-tokens"), consistency: "strong" });
const buffer = () => getStore({ name: contextStoreName("agent-buffer"), consistency: "strong" });

function withTimeout<T>(p: Promise<T>, fallback: T, ms = 5000): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

export async function putTokenEntry(hash: string, entry: TokenEntry): Promise<void> {
  await index().setJSON(hash, entry);
}

export async function revokeTokenEntry(hash: string): Promise<void> {
  await index().delete(hash);
}

/** Looks up a token hash. Lists first because a missing-key get can hang in some runtimes. */
export async function readTokenEntry(hash: string): Promise<TokenEntry | null> {
  const s = index();
  const listed = await withTimeout(s.list({ prefix: hash }), { blobs: [], directories: [] });
  if (!listed.blobs.some((b) => b.key === hash)) return null;
  return withTimeout(s.get(hash, { type: "json" }) as Promise<TokenEntry | null>, null);
}

export type BufferedAgentCall = { type: "checkin" | "activity"; entry: TokenEntry; payload: unknown; receivedAt: string };

export async function bufferAgentCall(call: BufferedAgentCall): Promise<string> {
  const id = crypto.randomUUID();
  await buffer().setJSON(`p/${id}`, call);
  return id;
}

export async function listAgentCalls(limit = 200): Promise<{ key: string; call: BufferedAgentCall }[]> {
  const s = buffer();
  const { blobs } = await withTimeout(s.list({ prefix: "p/" }), { blobs: [], directories: [] }, 10_000);
  const out: { key: string; call: BufferedAgentCall }[] = [];
  for (const b of blobs.slice(0, limit)) {
    const raw = await withTimeout(s.get(b.key, { type: "text" }) as Promise<string | null>, null);
    if (raw) out.push({ key: b.key, call: JSON.parse(raw) as BufferedAgentCall });
  }
  return out;
}

export async function removeAgentCalls(keys: string[]): Promise<void> {
  const s = buffer();
  await Promise.all(keys.map((k) => s.delete(k)));
}

export async function claimAgentFlush(windowMs = 60_000): Promise<boolean> {
  const s = buffer();
  const listed = await withTimeout(s.list({ prefix: "flush-scheduled" }), { blobs: [], directories: [] });
  if (listed.blobs.length) {
    const raw = await withTimeout(s.get("flush-scheduled", { type: "text" }) as Promise<string | null>, null);
    if (raw && Date.now() - Number(raw) < windowMs) return false;
  }
  await s.set("flush-scheduled", String(Date.now()));
  return true;
}
