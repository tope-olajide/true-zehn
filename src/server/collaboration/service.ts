import "server-only";
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Source } from "@/server/ask/rules";
import { fetchByIds } from "@/server/ask/search";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { comments, mentions, reactions, user, workspaceMembers, type DiscussableType } from "@/server/db/schema";
import { discussableTypes } from "@/server/db/schema/collaboration";
import { ServiceError } from "@/server/errors";
import { notify } from "@/server/notifications/emit";
import type { Actor } from "@/server/workspaces/service";
import { isReaction, parseMentions, summarizeReactions, threads, validateComment, type ReactionSummary } from "./rules";

/**
 * Comments, reactions and mentions on shared records (FR-023, FR-065). A discussion is only as
 * visible as its record: every read and write checks the reader can see the record, and a
 * mention is stored and notified only if the mentioned person can see it too.
 */

const UUID = /^[0-9a-f-]{36}$/;
export const isDiscussable = (t: string): t is DiscussableType => (discussableTypes as readonly string[]).includes(t);

/** The record as the reader sees it, or null if it doesn't exist for them. */
export async function discussionTarget(actor: Actor, type: DiscussableType, id: string): Promise<Source | null> {
  if (!UUID.test(id)) return null;
  const [s] = await fetchByIds(actor, type, [id]);
  return s ?? null;
}

async function requireTarget(actor: Actor, type: string, id: string): Promise<Source & { type: DiscussableType }> {
  if (!isDiscussable(type)) throw new ServiceError("You can't comment on that.");
  const t = await discussionTarget(actor, type, id);
  if (!t) throw new ServiceError("That record doesn't exist or you can't see it.");
  return t as Source & { type: DiscussableType };
}

/** Builds the access view of another member, so the same visibility rules decide what they'd see. */
async function memberActors(actor: Actor, memberIds: string[]): Promise<(Actor & { name: string; username: string | null })[]> {
  if (!memberIds.length) return [];
  const rows = await getDb()
    .select({ memberId: workspaceMembers.id, userId: workspaceMembers.userId, role: workspaceMembers.role, name: user.name, username: user.username })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), inArray(workspaceMembers.id, memberIds), eq(workspaceMembers.status, "active"), eq(user.memberType, "human")));
  return rows.map((r) => ({ userId: r.userId, memberId: r.memberId, workspaceId: actor.workspaceId, workspaceSlug: actor.workspaceSlug, role: r.role, name: r.name, username: r.username }));
}

/** Of these members, those who can see the record (FR-065: mentions limited to them). */
export async function membersWhoCanSee(actor: Actor, type: DiscussableType, id: string, memberIds: string[]) {
  const people = await memberActors(actor, memberIds);
  const seen = await Promise.all(people.map(async (p) => ((await fetchByIds(p, type, [id])).length ? p : null)));
  return seen.filter((p): p is NonNullable<typeof p> => p !== null);
}

type CommentRow = { id: string; parentId: string | null; authorMemberId: string; authorName: string; authorUsername: string | null; body: string; createdAt: Date; editedAt: Date | null; deletedAt: Date | null };

export async function loadDiscussion(actor: Actor, type: DiscussableType, id: string) {
  const target = await discussionTarget(actor, type, id);
  if (!target) return null;
  const db = getDb();
  const rows: CommentRow[] = await db
    .select({ id: comments.id, parentId: comments.parentId, authorMemberId: comments.authorMemberId, authorName: user.name, authorUsername: user.username, body: comments.body, createdAt: comments.createdAt, editedAt: comments.editedAt, deletedAt: comments.deletedAt })
    .from(comments)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, comments.authorMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(comments.workspaceId, actor.workspaceId), eq(comments.targetType, type), eq(comments.targetId, id)))
    .orderBy(asc(comments.createdAt))
    .limit(500);
  const commentIds = rows.map((r) => r.id);
  const reactRows = await db
    .select({ targetType: reactions.targetType, targetId: reactions.targetId, emoji: reactions.emoji, memberId: reactions.memberId, name: user.name })
    .from(reactions)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, reactions.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(reactions.workspaceId, actor.workspaceId), sql`((${reactions.targetType} = ${type} and ${reactions.targetId} = ${id})${commentIds.length ? sql` or (${reactions.targetType} = 'comment' and ${reactions.targetId} in ${commentIds})` : sql``})`))
    .limit(5000);
  const mentioned = commentIds.length
    ? await db.select({ commentId: mentions.commentId, username: user.username }).from(mentions).innerJoin(workspaceMembers, eq(workspaceMembers.id, mentions.memberId)).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(inArray(mentions.commentId, commentIds))
    : [];
  const byTarget = (t: string, tid: string) => summarizeReactions(reactRows.filter((r) => r.targetType === t && r.targetId === tid), actor.memberId);
  const withExtras = rows.map((r) => ({
    ...r,
    body: r.deletedAt ? "" : r.body,
    reactions: r.deletedAt ? [] : byTarget("comment", r.id),
    mentions: mentioned.filter((m) => m.commentId === r.id && m.username).map((m) => m.username!.toLowerCase()),
    mine: r.authorMemberId === actor.memberId,
  }));
  return { target, recordReactions: byTarget(type, id), threads: threads(withExtras), total: rows.filter((r) => !r.deletedAt).length };
}

/** Active people in the workspace for the "Mention someone" picker (access is checked when posting). */
export async function mentionCandidates(actor: Actor) {
  return getDb()
    .select({ memberId: workspaceMembers.id, name: user.name, username: user.username })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human")))
    .orderBy(asc(user.name))
    .limit(200);
}

export type CommentResult = { id: string; notified: string[]; skipped: string[] };

export async function addComment(actor: Actor, input: { type: string; id: string; parentId: string | null; body: string }): Promise<CommentResult> {
  assertCan(actor.role, "content.write");
  const target = await requireTarget(actor, input.type, input.id);
  const v = validateComment(input.body);
  if (!v.ok) throw new ServiceError(v.error, "body");
  const db = getDb();
  let parent: { id: string; authorMemberId: string } | undefined;
  if (input.parentId) {
    [parent] = await db
      .select({ id: comments.id, authorMemberId: comments.authorMemberId })
      .from(comments)
      .where(and(eq(comments.id, input.parentId), eq(comments.workspaceId, actor.workspaceId), eq(comments.targetType, target.type), eq(comments.targetId, target.id), isNull(comments.parentId)))
      .limit(1);
    if (!parent) throw new ServiceError("That comment isn't there any more.");
  }
  const [row] = await db.insert(comments).values({ workspaceId: actor.workspaceId, targetType: target.type, targetId: target.id, parentId: parent?.id ?? null, authorMemberId: actor.memberId, body: v.body }).returning({ id: comments.id });

  // Mentions: resolve @usernames to members, keep only those who can see the record.
  const names = parseMentions(v.body);
  const found = names.length
    ? await db
        .select({ memberId: workspaceMembers.id, username: user.username })
        .from(workspaceMembers)
        .innerJoin(user, eq(user.id, workspaceMembers.userId))
        .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), inArray(sql`lower(${user.username})`, names)))
    : [];
  const candidates = found.map((f) => f.memberId).filter((m) => m !== actor.memberId);
  const allowed = await membersWhoCanSee(actor, target.type, target.id, candidates);
  const allowedIds = new Set(allowed.map((a) => a.memberId));
  const skipped = found.filter((f) => f.memberId !== actor.memberId && !allowedIds.has(f.memberId)).map((f) => `@${f.username}`);
  if (allowed.length) await db.insert(mentions).values(allowed.map((a) => ({ commentId: row.id, memberId: a.memberId }))).onConflictDoNothing();

  // Check-ins have no page of their own: their discussion page holds the thread.
  const path = target.type === "checkin" ? `/discuss/checkin/${target.id}` : target.href;
  const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
  const who = me?.name ?? "Someone";
  if (allowed.length) {
    await notify({ workspaceId: actor.workspaceId, recipients: allowed.map((a) => a.memberId), type: "comment.mention", title: `${who} mentioned you on “${target.title.slice(0, 80)}”`, body: v.body.slice(0, 200), path, actorMemberId: actor.memberId, dedupeKey: `mention:${row.id}` });
  }
  if (parent && parent.authorMemberId !== actor.memberId && !allowedIds.has(parent.authorMemberId)) {
    const [p] = await membersWhoCanSee(actor, target.type, target.id, [parent.authorMemberId]);
    if (p) await notify({ workspaceId: actor.workspaceId, recipients: [p.memberId], type: "comment.reply", title: `${who} replied to your comment on “${target.title.slice(0, 80)}”`, body: v.body.slice(0, 200), path, actorMemberId: actor.memberId, dedupeKey: `reply:${row.id}` });
  }
  return { id: row.id, notified: allowed.map((a) => a.name), skipped };
}

async function ownComment(actor: Actor, id: string) {
  if (!UUID.test(id)) throw new ServiceError("That comment doesn't exist.");
  const [c] = await getDb().select().from(comments).where(and(eq(comments.id, id), eq(comments.workspaceId, actor.workspaceId))).limit(1);
  if (!c) throw new ServiceError("That comment doesn't exist.");
  // The reader must still see the record (access can change after commenting).
  await requireTarget(actor, c.targetType, c.targetId);
  return c;
}

export async function editComment(actor: Actor, id: string, body: string): Promise<void> {
  const c = await ownComment(actor, id);
  if (c.authorMemberId !== actor.memberId) throw new ForbiddenError("Only the author can edit a comment.");
  if (c.deletedAt) throw new ServiceError("That comment was deleted.");
  const v = validateComment(body);
  if (!v.ok) throw new ServiceError(v.error, "body");
  // Edits don't notify again; new @mentions in an edit aren't stored, to avoid surprise pings.
  await getDb().update(comments).set({ body: v.body, editedAt: new Date() }).where(eq(comments.id, c.id));
}

export async function deleteComment(actor: Actor, id: string): Promise<void> {
  const c = await ownComment(actor, id);
  const admin = actor.role === "owner" || actor.role === "admin";
  if (c.authorMemberId !== actor.memberId && !admin) throw new ForbiddenError("Only the author or an admin can delete a comment.");
  await getDb().update(comments).set({ body: "", deletedAt: new Date() }).where(eq(comments.id, c.id));
  await getDb().delete(reactions).where(and(eq(reactions.targetType, "comment"), eq(reactions.targetId, c.id)));
}

/** Adds or removes my reaction on a record or a comment. */
export async function toggleReaction(actor: Actor, targetType: string, targetId: string, emoji: string): Promise<{ on: boolean }> {
  assertCan(actor.role, "content.write");
  if (!isReaction(emoji)) throw new ServiceError("Pick one of the reactions.");
  if (targetType === "comment") {
    const c = await ownComment(actor, targetId);
    if (c.deletedAt) throw new ServiceError("That comment was deleted.");
  } else await requireTarget(actor, targetType, targetId);
  const db = getDb();
  const key = and(eq(reactions.targetType, targetType as DiscussableType), eq(reactions.targetId, targetId), eq(reactions.memberId, actor.memberId), eq(reactions.emoji, emoji));
  const removed = await db.delete(reactions).where(key).returning({ e: reactions.emoji });
  if (removed.length) return { on: false };
  await db.insert(reactions).values({ workspaceId: actor.workspaceId, targetType: targetType as DiscussableType, targetId, memberId: actor.memberId, emoji }).onConflictDoNothing();
  return { on: true };
}

/** Reactions and comment counts for a list of records the reader already sees (team check-ins). */
export async function discussionSummaries(actor: Actor, type: DiscussableType, ids: string[]): Promise<Map<string, { reactions: ReactionSummary[]; comments: number }>> {
  const out = new Map<string, { reactions: ReactionSummary[]; comments: number }>();
  const clean = ids.filter((i) => UUID.test(i)).slice(0, 200);
  if (!clean.length) return out;
  const db = getDb();
  const [rs, cs] = await Promise.all([
    db
      .select({ targetId: reactions.targetId, emoji: reactions.emoji, memberId: reactions.memberId, name: user.name })
      .from(reactions)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, reactions.memberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(reactions.workspaceId, actor.workspaceId), eq(reactions.targetType, type), inArray(reactions.targetId, clean))),
    db
      .select({ targetId: comments.targetId, n: count() })
      .from(comments)
      .where(and(eq(comments.workspaceId, actor.workspaceId), eq(comments.targetType, type), inArray(comments.targetId, clean), isNull(comments.deletedAt)))
      .groupBy(comments.targetId),
  ]);
  for (const id of clean) out.set(id, { reactions: summarizeReactions(rs.filter((r) => r.targetId === id), actor.memberId), comments: cs.find((c) => c.targetId === id)?.n ?? 0 });
  return out;
}
