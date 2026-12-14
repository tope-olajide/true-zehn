import "server-only";
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "@/server/platform/context";
import { avatarProblem, sniffImageType, type AvatarType } from "./image";

/**
 * Avatars live in Netlify Blobs under random keys (never guessable, never reused), so the serving
 * route can cache them forever at the CDN and never touches the database.
 */
function store() {
  return getStore({ name: contextStoreName("avatars"), consistency: "strong" });
}

function withTimeout<T>(p: Promise<T>, ms = 4000): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

export const AVATAR_KEY_RE = /^[0-9a-f-]{36}$/;

export async function saveAvatar(file: File): Promise<{ key: string } | { error: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  const problem = avatarProblem(bytes.byteLength, type);
  if (problem) return { error: problem };
  const key = crypto.randomUUID();
  await store().set(key, bytes.buffer as ArrayBuffer, { metadata: { contentType: type } });
  return { key };
}

export async function deleteAvatar(key: string | null): Promise<void> {
  if (!key || !AVATAR_KEY_RE.test(key)) return;
  try {
    await withTimeout(store().delete(key));
  } catch (e) {
    console.error("avatar delete failed", e);
  }
}

export async function readAvatar(key: string): Promise<{ data: ArrayBuffer; contentType: AvatarType } | null> {
  if (!AVATAR_KEY_RE.test(key)) return null;
  const s = store();
  // A missing key can hang inside the Next.js runtime (platform-verification #10): check first.
  const listed = await withTimeout(s.list({ prefix: key }));
  if (!listed?.blobs.some((b) => b.key === key)) return null;
  const res = await withTimeout(s.getWithMetadata(key, { type: "arrayBuffer" }));
  if (!res) return null;
  const contentType = (res.metadata as { contentType?: AvatarType }).contentType;
  return contentType ? { data: res.data, contentType } : null;
}
