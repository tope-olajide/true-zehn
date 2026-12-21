import "server-only";
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "./context";

/**
 * Instance flags kept in Netlify Blobs so reading them never wakes the database (cost firewall rule 9).
 * Reading a missing key can hang inside the Next.js runtime (docs/platform-verification.md #10),
 * so reads check existence with list() first and every call is time-boxed.
 */
export type InstanceFlags = {
  /** Owner claimed the instance at /setup. */
  claimed: boolean;
  /** Emergency switch: closes sign-ups and limits AI and scheduled work to the owner and the demo account. */
  lowPower: boolean;
};

const DEFAULTS: InstanceFlags = { claimed: false, lowPower: false };
const KEY = "instance-flags";

function store() {
  return getStore({ name: contextStoreName("flags"), consistency: "strong" });
}

function withTimeout<T>(p: Promise<T>, fallback: T, ms = 4000): Promise<T> {
  return Promise.race([p, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

export async function readFlags(): Promise<InstanceFlags> {
  try {
    const s = store();
    const { blobs } = await withTimeout(s.list({ prefix: KEY }), { blobs: [], directories: [] });
    if (!blobs.some((b) => b.key === KEY)) return DEFAULTS;
    const value = await withTimeout(s.get(KEY, { type: "json" }) as Promise<Partial<InstanceFlags> | null>, null);
    return { ...DEFAULTS, ...(value ?? {}) };
  } catch {
    return DEFAULTS;
  }
}

export async function writeFlags(patch: Partial<InstanceFlags>): Promise<InstanceFlags> {
  const next = { ...(await readFlags()), ...patch };
  await store().setJSON(KEY, next);
  return next;
}
