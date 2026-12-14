import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import { aiConfigured, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { assertCan, can, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import {
  learningGoals,
  learningHighlights,
  learningItems,
  learningReflections,
  projects,
  recordLinks,
  teamMembers,
  teams,
  user,
  workspaceMembers,
  type LearningStatus,
  type LearningType,
} from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { loadGoal, visibleGoals } from "@/server/goals/service";
import { canUpdateGoal } from "@/server/goals/rules";
import { notify } from "@/server/notifications/emit";
import type { Actor } from "@/server/workspaces/service";
import { parseSummary, SUMMARY_SYSTEM, summaryUser } from "./ai";
import { extractHtml, extractPdf, isPdf, type Extracted } from "./extract";
import { fetchSafe, FetchBlocked } from "./fetch-safe";
import { deletePdf, PDF_MAX_BYTES, savePdf } from "./files";
import { canSeeItem, CONTENT_MAX, guessType, readingProgress, rulesSummary, wordCount } from "./rules";

export const LEARNING_LINK = { fromType: "goal", toType: "learning", linkType: "supports" } as const;
type Item = typeof learningItems.$inferSelect;

async function myTeamIds(actor: Actor): Promise<string[]> {
  const rows = await getDb().select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)));
  return rows.map((r) => r.id);
}

/** SQL twin of canSeeItem. */
function visible(actor: Actor, teamIds: string[]): SQL {
  return and(
    eq(learningItems.workspaceId, actor.workspaceId),
    or(eq(learningItems.ownerMemberId, actor.memberId), eq(learningItems.visibility, "workspace"), teamIds.length ? and(eq(learningItems.visibility, "team"), inArray(learningItems.teamId, teamIds)) : sql`false`),
  )!;
}

async function loadItem(actor: Actor, id: string): Promise<{ item: Item; teamIds: string[] }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ServiceError("That item doesn't exist.");
  const teamIds = await myTeamIds(actor);
  const [item] = await getDb().select().from(learningItems).where(and(eq(learningItems.id, id), visible(actor, teamIds))).limit(1);
  if (!item || !canSeeItem({ memberId: actor.memberId, teamIds: new Set(teamIds) }, item)) throw new ServiceError("That item doesn't exist or you can't see it.");
  return { item, teamIds };
}

async function ownItem(actor: Actor, id: string): Promise<Item> {
  const { item } = await loadItem(actor, id);
  if (item.ownerMemberId !== actor.memberId) throw new ForbiddenError("Only the person who saved it can change it.");
  return item;
}

// Capture ------------------------------------------------------------------------------------

export type CaptureLearning = {
  url: string | null;
  title: string | null;
  author: string | null;
  type: LearningType | null;
  topics: string[];
  notes: string | null;
  visibility: "private" | "team" | "workspace";
  teamId: string | null;
  projectId: string | null;
  status: LearningStatus;
  pdf: File | null;
};

/**
 * Saves a link (fetched through the SSRF guard), an uploaded PDF, a book or course by hand, or a
 * quick note (FR-032, FR-037). A link that can't be fetched is still saved, with the reason.
 */
export async function captureLearning(actor: Actor, input: CaptureLearning): Promise<{ id: string; warning: string | null }> {
  assertCan(actor.role, "content.write");
  const teamIds = await myTeamIds(actor);
  if (input.teamId && !teamIds.includes(input.teamId)) throw new ServiceError("Choose one of your teams.", "teamId");
  if (input.visibility === "team" && !input.teamId) throw new ServiceError("Choose a team, or keep it private.", "visibility");
  if (input.projectId) {
    const [p] = await getDb().select({ id: projects.id }).from(projects).where(and(eq(projects.id, input.projectId), eq(projects.workspaceId, actor.workspaceId))).limit(1);
    if (!p) throw new ServiceError("Choose a project from this workspace.", "projectId");
  }
  let ex: Extracted | null = null;
  let pdfKey: string | null = null;
  let warning: string | null = null;
  let type = input.type;
  let url = input.url;
  if (input.pdf && input.pdf.size) {
    if (input.pdf.size > PDF_MAX_BYTES) throw new ServiceError("Use a PDF of 5 MB or less.", "pdf");
    const bytes = new Uint8Array(await input.pdf.arrayBuffer());
    if (!isPdf(bytes)) throw new ServiceError("That file isn't a PDF.", "pdf");
    pdfKey = await savePdf(bytes);
    ex = await extractPdf(bytes).catch(() => null);
    if (!ex?.text) warning = "The PDF is saved, but its text couldn't be read (it may be scanned images), so there's no summary.";
    type ??= "pdf";
  } else if (url) {
    try {
      const r = await fetchSafe(url);
      url = r.url;
      if (r.contentType.includes("pdf") || isPdf(new Uint8Array(r.body.subarray(0, 5)))) {
        ex = await extractPdf(new Uint8Array(r.body)).catch(() => null);
        type ??= "pdf";
      } else if (r.contentType.includes("html") || r.contentType.includes("xml") || !r.contentType) {
        ex = extractHtml(r.body.toString("utf8"), r.url);
      } else if (r.contentType.startsWith("text/")) {
        const text = r.body.toString("utf8").slice(0, CONTENT_MAX);
        ex = { title: null, author: null, siteName: new URL(r.url).hostname, text, excerpt: text.slice(0, 300), words: wordCount(text) };
      } else warning = "Saved the link. This kind of file can't be read in TrueZehn, so there's no summary.";
      type ??= guessType(r.url, r.contentType);
    } catch (e) {
      if (!(e instanceof FetchBlocked)) console.error("library fetch failed", e instanceof Error ? e.message : e);
      const reason = e instanceof FetchBlocked ? e.message : "The page couldn't be fetched.";
      // A blocked (private or local) address is refused outright; other failures still save the link.
      if (e instanceof FetchBlocked && /private|local|http and https|username|ports|valid link/.test(reason)) throw new ServiceError(reason, "url");
      warning = `Saved the link, but couldn't read the page: ${reason}`;
      type ??= guessType(url);
    }
  }
  type ??= input.notes && !url ? "note" : "article";
  const title = (input.title || ex?.title || (url ? new URL(url).hostname + new URL(url).pathname : null) || (input.notes ? input.notes.split("\n")[0].slice(0, 80) : null))?.slice(0, 200);
  if (!title) throw new ServiceError("Give it a title, a link, a file, or a note.", "title");
  const now = new Date();
  const text = ex?.text || null;
  const [row] = await getDb()
    .insert(learningItems)
    .values({
      workspaceId: actor.workspaceId,
      ownerMemberId: actor.memberId,
      type,
      title,
      url,
      author: input.author || ex?.author || null,
      siteName: ex?.siteName ?? null,
      topics: input.topics,
      visibility: input.visibility,
      teamId: input.teamId,
      projectId: input.projectId,
      status: input.status,
      notes: input.notes,
      content: text,
      excerpt: ex?.excerpt ?? null,
      wordCount: text ? ex!.words : input.notes ? wordCount(input.notes) : null,
      pdfKey,
      fetchError: warning,
      startedAt: input.status !== "inbox" ? now : null,
      completedAt: input.status === "completed" ? now : null,
    })
    .returning({ id: learningItems.id });
  if (input.visibility !== "private") await announce(actor, row.id, title, input.visibility, input.teamId);
  return { id: row.id, warning };
}

/** "Shared to the library" for teammates (team or workspace items only). */
async function announce(actor: Actor, id: string, title: string, visibility: "team" | "workspace", teamId: string | null) {
  const db = getDb();
  // Only the item's team hears about it; workspace-wide items without a team stay quiet (no broadcast noise).
  const recipients = teamId ? (await db.select({ id: teamMembers.memberId }).from(teamMembers).where(eq(teamMembers.teamId, teamId))).map((r) => r.id) : [];
  void visibility;
  if (!recipients.length) return;
  const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
  await notify({ workspaceId: actor.workspaceId, recipients, type: "learning.shared", title: `${me?.name ?? "A teammate"} shared to the library`, body: title, path: `/library/${id}`, actorMemberId: actor.memberId, teamId, dedupeKey: `learning-shared:${id}` });
}

// Views ----------------------------------------------------------------------------------------

export type LibraryView = "inbox" | "reading" | "completed" | "team" | "notes";
export type LibraryFilters = { q: string; type: LearningType | null; topic: string | null };

const ownerUser = user;

export async function listLibrary(actor: Actor, view: LibraryView, f: LibraryFilters) {
  const teamIds = await myTeamIds(actor);
  const conds: (SQL | undefined)[] = [visible(actor, teamIds)];
  if (view === "team") conds.push(ne(learningItems.ownerMemberId, actor.memberId), ne(learningItems.visibility, "private"));
  else if (view === "notes") conds.push(eq(learningItems.ownerMemberId, actor.memberId), eq(learningItems.type, "note"));
  else conds.push(eq(learningItems.ownerMemberId, actor.memberId), eq(learningItems.status, view), ne(learningItems.type, "note"));
  if (f.type) conds.push(eq(learningItems.type, f.type));
  if (f.topic) conds.push(sql`${learningItems.topics} @> ${JSON.stringify([f.topic])}::jsonb`);
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    conds.push(or(ilike(learningItems.title, like), ilike(learningItems.author, like), ilike(learningItems.siteName, like), ilike(learningItems.notes, like), ilike(learningItems.summary, like)));
  }
  return getDb()
    .select({
      id: learningItems.id,
      title: learningItems.title,
      type: learningItems.type,
      url: learningItems.url,
      author: learningItems.author,
      siteName: learningItems.siteName,
      topics: learningItems.topics,
      visibility: learningItems.visibility,
      status: learningItems.status,
      summary: learningItems.summary,
      excerpt: learningItems.excerpt,
      wordCount: learningItems.wordCount,
      savedAt: learningItems.savedAt,
      ownerName: ownerUser.name,
      teamName: teams.name,
    })
    .from(learningItems)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, learningItems.ownerMemberId))
    .innerJoin(ownerUser, eq(ownerUser.id, workspaceMembers.userId))
    .leftJoin(teams, eq(teams.id, learningItems.teamId))
    .where(and(...conds))
    .orderBy(desc(learningItems.savedAt))
    .limit(100);
}

export async function libraryCounts(actor: Actor): Promise<Record<LearningStatus | "notes", number>> {
  const rows = await getDb()
    .select({ status: learningItems.status, type: learningItems.type, n: sql<number>`count(*)::int` })
    .from(learningItems)
    .where(and(eq(learningItems.workspaceId, actor.workspaceId), eq(learningItems.ownerMemberId, actor.memberId)))
    .groupBy(learningItems.status, learningItems.type);
  const out = { inbox: 0, reading: 0, completed: 0, notes: 0 };
  for (const r of rows) {
    if (r.type === "note") out.notes += r.n;
    else out[r.status] += r.n;
  }
  return out;
}

export async function myTopics(actor: Actor): Promise<string[]> {
  const rows = await getDb()
    .select({ t: sql<string>`jsonb_array_elements_text(${learningItems.topics})` })
    .from(learningItems)
    .where(visible(actor, await myTeamIds(actor)))
    .limit(2000);
  return [...new Set(rows.map((r) => r.t))].sort().slice(0, 60);
}

/** All your highlights, newest first (the Highlights view). */
export async function myHighlights(actor: Actor) {
  return getDb()
    .select({ id: learningHighlights.id, quote: learningHighlights.quote, note: learningHighlights.note, createdAt: learningHighlights.createdAt, itemId: learningItems.id, itemTitle: learningItems.title })
    .from(learningHighlights)
    .innerJoin(learningItems, eq(learningItems.id, learningHighlights.itemId))
    .where(and(eq(learningHighlights.memberId, actor.memberId), eq(learningItems.workspaceId, actor.workspaceId)))
    .orderBy(desc(learningHighlights.createdAt))
    .limit(200);
}

export async function getItem(actor: Actor, id: string) {
  const { item, teamIds } = await loadItem(actor, id);
  const db = getDb();
  const mine = item.ownerMemberId === actor.memberId;
  const [[owner], highlights, reflections, goalLinks, project, team] = await Promise.all([
    db.select({ name: user.name }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.id, item.ownerMemberId)).limit(1),
    db
      .select({ id: learningHighlights.id, quote: learningHighlights.quote, note: learningHighlights.note, memberId: learningHighlights.memberId, name: user.name, createdAt: learningHighlights.createdAt })
      .from(learningHighlights)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, learningHighlights.memberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      // Highlights are personal unless the item is shared; then everyone's are shown.
      .where(and(eq(learningHighlights.itemId, item.id), item.visibility === "private" ? eq(learningHighlights.memberId, actor.memberId) : undefined))
      .orderBy(asc(learningHighlights.createdAt)),
    db
      .select({ id: learningReflections.id, body: learningReflections.body, shared: learningReflections.shared, memberId: learningReflections.memberId, name: user.name, updatedAt: learningReflections.updatedAt })
      .from(learningReflections)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, learningReflections.memberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(learningReflections.itemId, item.id), item.visibility === "private" ? eq(learningReflections.memberId, actor.memberId) : or(eq(learningReflections.memberId, actor.memberId), eq(learningReflections.shared, true))))
      .orderBy(asc(learningReflections.createdAt)),
    db.select({ goalId: recordLinks.fromId }).from(recordLinks).where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.fromType, LEARNING_LINK.fromType), eq(recordLinks.toType, LEARNING_LINK.toType), eq(recordLinks.toId, item.id), isNotNull(recordLinks.confirmedAt))),
    item.projectId ? db.select({ name: projects.name, slug: projects.slug }).from(projects).where(eq(projects.id, item.projectId)).limit(1) : Promise.resolve([]),
    item.teamId ? db.select({ name: teams.name }).from(teams).where(eq(teams.id, item.teamId)).limit(1) : Promise.resolve([]),
  ]);
  const goalIds = new Set(goalLinks.map((g) => g.goalId));
  const goals = goalIds.size ? (await visibleGoals(actor)).filter((g) => goalIds.has(g.id)).map((g) => ({ id: g.id, title: g.title, progress: g.progress })) : [];
  return { item, mine, ownerName: owner?.name ?? "Former member", highlights, reflections, goals, project: project[0] ?? null, teamName: team[0]?.name ?? null, teamIds, canWrite: can(actor.role, "content.write") };
}

// Changes --------------------------------------------------------------------------------------

export async function updateItem(actor: Actor, id: string, input: { title: string; author: string | null; type: LearningType; topics: string[]; visibility: "private" | "team" | "workspace"; teamId: string | null; projectId: string | null; notes: string | null }): Promise<void> {
  const item = await ownItem(actor, id);
  if (input.title.length < 2 || input.title.length > 200) throw new ServiceError("Use 2 to 200 characters.", "title");
  const teamIds = await myTeamIds(actor);
  if (input.teamId && !teamIds.includes(input.teamId) && input.teamId !== item.teamId) throw new ServiceError("Choose one of your teams.", "teamId");
  if (input.visibility === "team" && !input.teamId) throw new ServiceError("Choose a team, or keep it private.", "visibility");
  await getDb()
    .update(learningItems)
    .set({ ...input, wordCount: item.content ? item.wordCount : input.notes ? wordCount(input.notes) : null, updatedAt: new Date() })
    .where(eq(learningItems.id, item.id));
  if (item.visibility === "private" && input.visibility !== "private") await announce(actor, item.id, input.title, input.visibility, input.teamId);
}

export async function setStatus(actor: Actor, id: string, status: LearningStatus): Promise<void> {
  const item = await ownItem(actor, id);
  const now = new Date();
  await getDb()
    .update(learningItems)
    .set({ status, startedAt: status !== "inbox" ? (item.startedAt ?? now) : null, completedAt: status === "completed" ? (item.completedAt ?? now) : null, updatedAt: now })
    .where(eq(learningItems.id, item.id));
}

export async function deleteItem(actor: Actor, id: string): Promise<void> {
  const item = await ownItem(actor, id);
  const db = getDb();
  await db.delete(recordLinks).where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.toType, LEARNING_LINK.toType), eq(recordLinks.toId, item.id)));
  await db.delete(learningItems).where(eq(learningItems.id, item.id));
  await deletePdf(item.pdfKey);
}

export async function addHighlight(actor: Actor, id: string, quote: string, note: string | null): Promise<void> {
  const { item } = await loadItem(actor, id);
  assertCan(actor.role, "content.write");
  const q = quote.replace(/\s+/g, " ").trim();
  if (q.length < 3 || q.length > 1000) throw new ServiceError("Select 3 to 1,000 characters to highlight.", "quote");
  await getDb().insert(learningHighlights).values({ itemId: item.id, memberId: actor.memberId, quote: q, note: note?.slice(0, 1000) || null });
}

export async function deleteHighlight(actor: Actor, highlightId: string): Promise<void> {
  await getDb().delete(learningHighlights).where(and(eq(learningHighlights.id, highlightId), eq(learningHighlights.memberId, actor.memberId)));
}

export async function saveReflection(actor: Actor, id: string, body: string, shared: boolean, reflectionId: string | null): Promise<void> {
  const { item } = await loadItem(actor, id);
  assertCan(actor.role, "content.write");
  if (body.trim().length < 2 || body.length > 5000) throw new ServiceError("Write 2 to 5,000 characters.", "body");
  const db = getDb();
  if (reflectionId) {
    const r = await db
      .update(learningReflections)
      .set({ body: body.trim(), shared, updatedAt: new Date() })
      .where(and(eq(learningReflections.id, reflectionId), eq(learningReflections.memberId, actor.memberId)))
      .returning({ id: learningReflections.id });
    if (!r.length) throw new ServiceError("That reflection doesn't exist.");
  } else await db.insert(learningReflections).values({ itemId: item.id, memberId: actor.memberId, body: body.trim(), shared });
}

export async function deleteReflection(actor: Actor, reflectionId: string): Promise<void> {
  await getDb().delete(learningReflections).where(and(eq(learningReflections.id, reflectionId), eq(learningReflections.memberId, actor.memberId)));
}

/** FR-035: the owner edits the summary and key ideas; the label changes to "Edited". */
export async function editSummary(actor: Actor, id: string, summary: string, keyIdeas: string[]): Promise<void> {
  const item = await ownItem(actor, id);
  if (summary.length > 2000) throw new ServiceError("Keep the summary under 2,000 characters.", "summary");
  await getDb()
    .update(learningItems)
    .set({ summary: summary.trim() || null, keyIdeas: keyIdeas.map((k) => k.trim()).filter(Boolean).slice(0, 8).map((idea) => ({ idea: idea.slice(0, 240), quote: null })), summarySource: "edited", updatedAt: new Date() })
    .where(eq(learningItems.id, item.id));
}

// summarizeLearningItem (FR-034) ---------------------------------------------------------------

/**
 * Writes the summary and key ideas. Only the owner can ask, and only for their own item: private
 * items are sent to the AI Gateway solely on this explicit request, and the result stays private.
 * Unchanged text reuses the saved summary. Without AI, the first sentences become the summary.
 */
export async function summarizeLearningItem(actor: Actor, u: { id: string; isOwner: boolean }, id: string): Promise<{ ok: boolean; message: string }> {
  const item = await ownItem(actor, id);
  const source = item.content || item.notes || "";
  if (wordCount(source) < 60) return { ok: false, message: "There isn't enough text to summarise. Add notes, or save a page TrueZehn can read." };
  const hash = createHash("sha256").update(source).digest("hex");
  if (item.summaryHash === hash && item.summarySource === "ai") return { ok: true, message: "The text hasn't changed, so no AI call was made." };
  const db = getDb();
  const saveRules = async (why: string) => {
    if (item.summarySource !== "edited") await db.update(learningItems).set({ summary: rulesSummary(source), keyIdeas: [], summarySource: "rules", summaryModel: null, summaryAt: new Date(), summaryHash: hash }).where(eq(learningItems.id, item.id));
    return { ok: false, message: `${why} The summary shows the opening sentences instead.` };
  };
  if (!aiConfigured()) return saveRules("AI isn't available on this deploy.");
  const gate = await aiGate(u);
  if (!gate.allowed) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "learning_summary", model: null, status: "blocked", detail: gate.reason });
    return saveRules(gate.reason);
  }
  try {
    const res = await callModel({ system: SUMMARY_SYSTEM, user: summaryUser(item, source), maxTokens: 700, userId: u.id });
    const parsed = parseSummary(res.text, source);
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "learning_summary", model: res.model, status: parsed.ok ? "ok" : "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens, detail: parsed.ok ? undefined : parsed.reason });
    if (!parsed.ok) return saveRules("The AI summary didn't pass our quote check.");
    await db.update(learningItems).set({ summary: parsed.value.summary, keyIdeas: parsed.value.keyIdeas, summarySource: "ai", summaryModel: res.model, summaryAt: new Date(), summaryHash: hash }).where(eq(learningItems.id, item.id));
    return { ok: true, message: "Summary written" };
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "learning_summary", model: null, status: "error", detail: String(e).slice(0, 200) });
    return saveRules("The AI service didn't respond.");
  }
}

// Goals and projects (FR-036, FR-043) ----------------------------------------------------------

export async function linkToGoal(actor: Actor, itemId: string, goalId: string): Promise<void> {
  const { item } = await loadItem(actor, itemId);
  const { g, v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError("Only people who can post updates to that goal can link to it.");
  // A private item would be hidden from the goal's readers anyway; ask to share it first.
  if (item.visibility === "private" && g.visibility !== "private") throw new ServiceError("Share this item with the team or workspace before linking it to a shared goal.", "goalId");
  await getDb()
    .insert(recordLinks)
    .values({ workspaceId: actor.workspaceId, ...LEARNING_LINK, fromId: g.id, toId: item.id, confirmedAt: new Date(), createdBy: actor.userId })
    .onConflictDoUpdate({ target: [recordLinks.workspaceId, recordLinks.fromType, recordLinks.fromId, recordLinks.toType, recordLinks.toId, recordLinks.linkType], set: { confirmedAt: new Date() } });
}

export async function unlinkFromGoal(actor: Actor, itemId: string, goalId: string): Promise<void> {
  const { v, a } = await loadGoal(actor, goalId);
  if (!canUpdateGoal(v, a)) throw new ForbiddenError();
  await getDb()
    .delete(recordLinks)
    .where(and(eq(recordLinks.workspaceId, actor.workspaceId), eq(recordLinks.fromType, LEARNING_LINK.fromType), eq(recordLinks.fromId, goalId), eq(recordLinks.toType, LEARNING_LINK.toType), eq(recordLinks.toId, itemId)));
}

/** The goal page's "What we learned" tab: linked items this reader can see. */
export async function learningForGoal(actor: Actor, goalId: string) {
  const teamIds = await myTeamIds(actor);
  return getDb()
    .select({ id: learningItems.id, title: learningItems.title, type: learningItems.type, summary: learningItems.summary, excerpt: learningItems.excerpt, ownerName: user.name })
    .from(recordLinks)
    .innerJoin(learningItems, eq(learningItems.id, recordLinks.toId))
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, learningItems.ownerMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(recordLinks.fromType, LEARNING_LINK.fromType), eq(recordLinks.fromId, goalId), eq(recordLinks.toType, LEARNING_LINK.toType), isNotNull(recordLinks.confirmedAt), visible(actor, teamIds)))
    .orderBy(desc(learningItems.savedAt));
}

/** Items the actor could link to a goal from the goal page. */
export async function linkableLearning(actor: Actor, goalVisibility: "private" | "team" | "workspace"): Promise<{ id: string; title: string }[]> {
  const teamIds = await myTeamIds(actor);
  return getDb()
    .select({ id: learningItems.id, title: learningItems.title })
    .from(learningItems)
    .where(and(visible(actor, teamIds), goalVisibility === "private" ? undefined : ne(learningItems.visibility, "private")))
    .orderBy(desc(learningItems.savedAt))
    .limit(50);
}

// Reading goal (FR-039) ------------------------------------------------------------------------

export async function readingGoal(actor: Actor) {
  const db = getDb();
  const [[g], done] = await Promise.all([
    db.select().from(learningGoals).where(eq(learningGoals.memberId, actor.memberId)).limit(1),
    db.select({ at: learningItems.completedAt }).from(learningItems).where(and(eq(learningItems.ownerMemberId, actor.memberId), isNotNull(learningItems.completedAt))).orderBy(desc(learningItems.completedAt)).limit(1000),
  ]);
  if (!g) return null;
  return { goal: g, progress: readingProgress(done.map((d) => d.at!), g, new Date()) };
}

export async function saveReadingGoal(actor: Actor, input: { period: "week" | "month"; target: number; streaks: boolean } | null): Promise<void> {
  const db = getDb();
  if (!input) return void (await db.delete(learningGoals).where(eq(learningGoals.memberId, actor.memberId)));
  if (!Number.isInteger(input.target) || input.target < 1 || input.target > 50) throw new ServiceError("Pick 1 to 50 items.", "target");
  const values = { memberId: actor.memberId, workspaceId: actor.workspaceId, ...input, updatedAt: new Date() };
  await db.insert(learningGoals).values(values).onConflictDoUpdate({ target: learningGoals.memberId, set: values });
}

/** Morning Brief: what you're reading now. */
export async function readingNow(actor: Actor) {
  return getDb()
    .select({ id: learningItems.id, title: learningItems.title, type: learningItems.type, wordCount: learningItems.wordCount })
    .from(learningItems)
    .where(and(eq(learningItems.workspaceId, actor.workspaceId), eq(learningItems.ownerMemberId, actor.memberId), eq(learningItems.status, "reading")))
    .orderBy(desc(learningItems.startedAt))
    .limit(3);
}
