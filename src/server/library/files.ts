import "server-only";
import { getStore } from "@netlify/blobs";
import { contextStoreName } from "@/server/platform/context";

/** Uploaded PDFs live in Netlify Blobs; the serving route checks the item's visibility first. */
export const PDF_MAX_BYTES = 5 * 1024 * 1024;
const KEY = /^[0-9a-f-]{36}$/;

function store() {
  return getStore({ name: contextStoreName("library-files"), consistency: "strong" });
}

function withTimeout<T>(p: Promise<T>, ms = 5000): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

export async function savePdf(bytes: Uint8Array): Promise<string> {
  const key = crypto.randomUUID();
  await store().set(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, { metadata: { contentType: "application/pdf" } });
  return key;
}

export async function readPdf(key: string): Promise<ArrayBuffer | null> {
  if (!KEY.test(key)) return null;
  const s = store();
  const listed = await withTimeout(s.list({ prefix: key }));
  if (!listed?.blobs.some((b) => b.key === key)) return null;
  return withTimeout(s.get(key, { type: "arrayBuffer" }));
}

export async function deletePdf(key: string | null): Promise<void> {
  if (!key || !KEY.test(key)) return;
  await withTimeout(store().delete(key)).catch(() => null);
}
