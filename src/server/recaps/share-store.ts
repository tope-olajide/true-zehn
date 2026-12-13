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

export function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function putShare(token: string, snapshot: RecapSnapshot): Promise<void> {
  if (!SHARE_TOKEN.test(token)) throw new Error("Bad share token.");
  await store().setJSON(token, snapshot);
}

export async function readShare(token: string): Promise<RecapSnapshot | null> {
  if (!SHARE_TOKEN.test(token)) return null;
  const s = (await store().get(token, { type: "json" }).catch(() => null)) as RecapSnapshot | null;
  return s && s.v === 1 ? s : null;
}

export async function deleteShare(token: string | null): Promise<void> {
  if (!token || !SHARE_TOKEN.test(token)) return;
  await store().delete(token);
}
