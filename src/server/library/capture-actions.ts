"use server";

import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { createCaptureToken, importFeed, importRows, revokeCaptureToken, type ImportResult } from "./capture-service";
import { IMPORT_MAX_BYTES, parseBookmarksHtml, parseCsvImport, parseOpml, type FeedRef } from "./imports";

export type ImportState = ActionResult & { message?: string; token?: string; feeds?: FeedRef[] };

function summary(r: ImportResult, what: string): string {
  const parts = [`Added ${r.added} ${r.added === 1 ? "item" : "items"} from ${what} to your Inbox (private).`];
  if (r.duplicates) parts.push(`${r.duplicates} already saved.`);
  if (r.invalid) parts.push(`${r.invalid} skipped (not web links, or private or local addresses).`);
  if (r.capped) parts.push(`${r.capped} over the 500-item limit; import the rest in another file.`);
  return parts.join(" ");
}

export async function importFileAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  try {
    const actor = await actorFromForm(fd);
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) return { fieldErrors: { file: "Choose a file." } };
    if (file.size > IMPORT_MAX_BYTES) return { fieldErrors: { file: "Use a file of 2 MB or less." } };
    const text = await file.text();
    const name = file.name.toLowerCase();
    if (name.endsWith(".opml") || name.endsWith(".xml") || /<opml\b/i.test(text.slice(0, 500))) {
      const feeds = parseOpml(text);
      if (!feeds.length) return { fieldErrors: { file: "No feeds found in that OPML file." } };
      return { ok: true, feeds, message: `Found ${feeds.length} ${feeds.length === 1 ? "feed" : "feeds"}. Import the ones you want below.` };
    }
    if (name.endsWith(".csv")) {
      const parsed = parseCsvImport(text);
      if (parsed.error) return { fieldErrors: { file: parsed.error } };
      const r = await importRows(actor, parsed.rows, parsed.invalid);
      refreshWorkspace(actor.workspaceSlug);
      return { ok: true, message: summary(r, "the CSV") };
    }
    if (/<a\s[^>]*href=/i.test(text)) {
      const parsed = parseBookmarksHtml(text);
      const r = await importRows(actor, parsed.rows, parsed.invalid);
      refreshWorkspace(actor.workspaceSlug);
      return { ok: true, message: summary(r, "your bookmarks") };
    }
    return { fieldErrors: { file: "Use a bookmarks .html export, a .csv with a URL column, or an .opml feed list." } };
  } catch (e) {
    return toActionError(e);
  }
}

export async function importFeedAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const url = str(fd, "feedUrl");
  if (!url) return { fieldErrors: { feedUrl: "Paste a feed URL." } };
  try {
    const actor = await actorFromForm(fd);
    const r = await importFeed(actor, /^https?:\/\//i.test(url) ? url : `https://${url}`);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: summary(r, r.title ? `“${r.title}”` : "the feed") };
  } catch (e) {
    return toActionError(e, { feedUrl: url });
  }
}

export async function createTokenAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  try {
    const actor = await actorFromForm(fd);
    const { token } = await createCaptureToken(actor, str(fd, "name"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, token, message: "Token created. Copy it now; it won't be shown again." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function revokeTokenAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const id = str(fd, "tokenId");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Unknown token." };
  try {
    const actor = await actorFromForm(fd);
    await revokeCaptureToken(actor, id);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Token revoked" };
  } catch (e) {
    return toActionError(e);
  }
}
