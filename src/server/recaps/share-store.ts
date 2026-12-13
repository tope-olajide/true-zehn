import "server-only";
import { randomBytes } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "@/server/platform/context";
import type { RecapSnapshot } from "./snapshot";

/**
 * Public recap share links (FR-059). The snapshot is written to Blobs when the owner shares, so
 * `/r/<token>` reads one blob and never wakes the database. Strong consistency: a revoked link
 * stops on the next request. This module must not import the database (checked by a test).
 */
export const SHARE_TOKEN = /^[A-Za-z0-9_-]{32}$/;

function store() {
  return getStore({ name: contextStoreName("recap-shares"), consistency: "strong" });
}

function withTimeout<T>(p: Promise<T>, ms = 4000): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

export function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function putShare(token: string, snapshot: RecapSnapshot): Promise<void> {
  if (!SHARE_TOKEN.test(token)) throw new Error("Bad share token.");
  await store().setJSON(token, snapshot);
}

export async function readShare(token: string): Promise<RecapSnapshot | null> {
  if (!SHARE_TOKEN.test(token)) return null;
  // A missing key can hang inside the Next.js runtime (platform-verification #10): check first.
  const st = store();
  const listed = await withTimeout(st.list({ prefix: token })).catch(() => null);
  if (!listed?.blobs.some((b) => b.key === token)) return null;
  const s = (await withTimeout(st.get(token, { type: "json" }) as Promise<RecapSnapshot | null>).catch(() => null)) as RecapSnapshot | null;
  return s && s.v === 1 ? s : null;
}

export async function deleteShare(token: string | null): Promise<void> {
  if (!token || !SHARE_TOKEN.test(token)) return;
  await store().delete(token);
}
