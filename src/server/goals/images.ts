import "server-only";
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "@/server/platform/context";
import { sniffImageType, type AvatarType } from "@/server/profiles/image";

/**
 * Images pasted into goal updates live in Netlify Blobs under random keys, tagged with their
 * workspace. The serving route only answers members of that workspace (FR-097).
 */
export const GOAL_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const GOAL_IMAGE_KEY = /^[0-9a-f-]{36}$/;

function store() {
  return getStore({ name: contextStoreName("goal-images"), consistency: "strong" });
}

function withTimeout<T>(p: Promise<T>, ms = 4000): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

export async function saveGoalImage(workspaceId: string, file: File): Promise<{ key: string } | { error: string }> {
  if (file.size === 0) return { error: "Choose an image file." };
  if (file.size > GOAL_IMAGE_MAX_BYTES) return { error: "Use an image of 2 MB or less." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return { error: "Use a PNG, JPEG, WebP, or GIF image." };
  const key = crypto.randomUUID();
  await store().set(key, bytes.buffer as ArrayBuffer, { metadata: { contentType: type, workspaceId } });
  return { key };
}

export async function readGoalImage(key: string): Promise<{ data: ArrayBuffer; contentType: AvatarType; workspaceId: string } | null> {
  if (!GOAL_IMAGE_KEY.test(key)) return null;
  const s = store();
  const listed = await withTimeout(s.list({ prefix: key }));
  if (!listed?.blobs.some((b) => b.key === key)) return null;
  const res = await withTimeout(s.getWithMetadata(key, { type: "arrayBuffer" }));
  if (!res) return null;
  const meta = res.metadata as { contentType?: AvatarType; workspaceId?: string };
  return meta.contentType && meta.workspaceId ? { data: res.data, contentType: meta.contentType, workspaceId: meta.workspaceId } : null;
}
