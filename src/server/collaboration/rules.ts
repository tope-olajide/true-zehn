/**
 * Collaboration rules (FR-023, FR-065), pure: mention parsing, comment validation, reaction
 * summaries and thread shape. Who may be mentioned is decided in the service (record access).
 */
import { REACTIONS, type Reaction } from "../db/schema/collaboration";

export const COMMENT_MAX = 4000;
export const MAX_MENTIONS = 10;

/** @usernames in a comment, lowercased, unique, in order. Emails (a@b.c) and @@ aren't mentions. */
export function parseMentions(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(/(^|[^\w@.])@([a-zA-Z0-9][a-zA-Z0-9_.]{1,29})/g)) {
    const u = m[2].replace(/\.+$/, "").toLowerCase();
    if (u.length >= 2 && !out.includes(u)) out.push(u);
  }
  return out.slice(0, MAX_MENTIONS);
}

export function validateComment(body: string): { ok: true; body: string } | { ok: false; error: string } {
  const b = body.replace(/\r\n/g, "\n").trim();
  if (!b) return { ok: false, error: "Write something first." };
  if (b.length > COMMENT_MAX) return { ok: false, error: `Keep it under ${COMMENT_MAX} characters.` };
  return { ok: true, body: b };
}

export const isReaction = (e: string): e is Reaction => (REACTIONS as readonly string[]).includes(e);

export type ReactionSummary = { emoji: Reaction; count: number; mine: boolean; names: string[] };

/** Counts per emoji in the fixed order, with who reacted (shown on hover) and whether I did. */
export function summarizeReactions(rows: { emoji: string; memberId: string; name: string }[], me: string): ReactionSummary[] {
  return REACTIONS.map((emoji) => {
    const r = rows.filter((x) => x.emoji === emoji);
    return { emoji, count: r.length, mine: r.some((x) => x.memberId === me), names: r.map((x) => x.name) };
  }).filter((s) => s.count > 0);
}

export type ThreadComment<T> = T & { replies: T[] };

/** Top-level comments oldest first, each with its replies oldest first. Orphans are dropped. */
export function threads<T extends { id: string; parentId: string | null; createdAt: Date }>(rows: T[]): ThreadComment<T>[] {
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const top = sorted.filter((c) => !c.parentId);
  return top.map((c) => ({ ...c, replies: sorted.filter((r) => r.parentId === c.id) }));
}

/** Splits text into plain parts and @mentions of known usernames, for highlighting. */
export function mentionParts(body: string, known: Set<string>): { text: string; mention: boolean }[] {
  const parts: { text: string; mention: boolean }[] = [];
  let last = 0;
  for (const m of body.matchAll(/(^|[^\w@.])@([a-zA-Z0-9][a-zA-Z0-9_.]{1,29})/g)) {
    const u = m[2].replace(/\.+$/, "");
    if (!known.has(u.toLowerCase())) continue;
    const startAt = (m.index ?? 0) + m[1].length;
    if (startAt > last) parts.push({ text: body.slice(last, startAt), mention: false });
    parts.push({ text: `@${u}`, mention: true });
    last = startAt + 1 + u.length;
  }
  if (last < body.length) parts.push({ text: body.slice(last), mention: false });
  return parts;
}
