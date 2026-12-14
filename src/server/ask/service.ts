import "server-only";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { listProjects } from "@/server/activity/service";
import { aiConfigured, callModel, streamModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { actorToday } from "@/server/checkins/service";
import { getDb } from "@/server/db";
import { askConversations, askMessages, teams, teamMembers, type AskCitation, type AskPlan, type SourceType } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import type { Actor } from "@/server/workspaces/service";
import { ANSWER_SYSTEM, answerUser, checkAnswer, coverageNote, mergeSources, PLAN_SYSTEM, parsePlan, planUser, rulesPlan, sourcesPacket, type Source } from "./rules";
import { ALL_TYPES, expandLinks, fetchByIds, recentAll, searchAll } from "./search";

type AiUser = { id: string; isOwner: boolean };
export type AskFilters = { from: string | null; to: string | null; teamId: string | null; projectId: string | null; source: string | null; actorType: "human" | "agent" | null; types: SourceType[] };

async function ownConversation(actor: Actor, id: string) {
  const [c] = await getDb().select().from(askConversations).where(and(eq(askConversations.id, id), eq(askConversations.memberId, actor.memberId))).limit(1);
  if (!c) throw new ServiceError("That conversation doesn't exist.");
  return c;
}

/** planAskQuery: the model may only produce filters (terms, dates, types, team, project). */
async function planAskQuery(actor: Actor, u: AiUser, question: string, filters: AskFilters): Promise<AskPlan> {
  const { today } = await actorToday(actor);
  const myTeamsRows = await getDb().select({ id: teams.id, name: teams.name }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId)).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)));
  const projects = await listProjects(actor);
  const base = rulesPlan(question, today);
  // Filters the person picked always win over anything inferred.
  const apply = (p: AskPlan): AskPlan => ({ ...p, from: filters.from ?? p.from, to: filters.to ?? p.to, teamId: filters.teamId ?? p.teamId, projectId: filters.projectId ?? p.projectId, source: filters.source ?? p.source, actorType: filters.actorType ?? p.actorType, types: filters.types.length ? filters.types : p.types });
  if (!aiConfigured() || base.terms.length >= 2) return apply(base); // simple questions need no planning call
  const gate = await aiGate(u);
  if (!gate.allowed) return apply(base);
  try {
    const res = await callModel({ system: PLAN_SYSTEM, user: planUser(question, today, myTeamsRows.map((t) => t.name), projects.map((p) => p.name)), maxTokens: 250, userId: u.id });
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "ask_plan", model: res.model, status: "ok", inputTokens: res.inputTokens, outputTokens: res.outputTokens });
    return apply(parsePlan(res.text, myTeamsRows, projects, base));
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "ask_plan", model: null, status: "error", detail: String(e).slice(0, 200) });
    return apply(base);
  }
}

export type Prepared = { conversationId: string; question: string; plan: AskPlan; sources: Source[]; coverage: string; history: { q: string; a: string }[] };

/** Saves the question, plans, and retrieves permitted sources (hits plus linked records). */
export async function prepareAsk(actor: Actor, u: AiUser, input: { question: string; conversationId: string | null; filters: AskFilters }): Promise<Prepared> {
  const question = input.question.trim();
  if (question.length < 3 || question.length > 1000) throw new ServiceError("Ask in 3 to 1,000 characters.", "question");
  const db = getDb();
  let conversationId = input.conversationId;
  const history: { q: string; a: string }[] = [];
  if (conversationId) {
    await ownConversation(actor, conversationId);
    const prior = await db.select({ role: askMessages.role, content: askMessages.content }).from(askMessages).where(eq(askMessages.conversationId, conversationId)).orderBy(desc(askMessages.createdAt)).limit(4);
    const ordered = prior.reverse();
    for (let i = 0; i + 1 < ordered.length; i++) if (ordered[i].role === "user" && ordered[i + 1].role === "assistant") history.push({ q: ordered[i].content, a: ordered[i + 1].content });
    await db.update(askConversations).set({ updatedAt: new Date() }).where(eq(askConversations.id, conversationId));
  } else {
    const [c] = await db.insert(askConversations).values({ workspaceId: actor.workspaceId, memberId: actor.memberId, title: question.slice(0, 120) }).returning({ id: askConversations.id });
    conversationId = c.id;
  }
  const plan = await planAskQuery(actor, u, question, input.filters);
  await db.insert(askMessages).values({ conversationId, role: "user", content: question, plan });
  const { sources: hits, types } = await searchAll(actor, plan, 8);
  // Broad questions ("what shipped last week?") match few words, because records rarely say
  // "shipped": add the newest records in the asked time range and types, as Standing Questions do.
  const recent = hits.length < 4 ? await recentAll(actor, plan, 6) : [];
  const linked = await expandLinks(actor, hits.slice(0, 8), 6);
  const sources = mergeSources([...hits.slice(0, 14), ...recent.map((r) => ({ ...r, score: 0 }))], linked, 20).map((s) => ({ ...s, href: `/w/${actor.workspaceSlug}${s.href}` }));
  return { conversationId, question, plan, sources, coverage: coverageNote(plan, sources, types.length ? types : ALL_TYPES), history };
}

export type AskEvent =
  | { type: "meta"; conversationId: string; sources: { ref: string; type: SourceType; title: string; date: string; href: string }[]; coverage: string; plan: AskPlan }
  | { type: "delta"; text: string }
  | { type: "done"; messageId: string; status: "answered" | "insufficient" | "unverified" | "sources"; text: string; refs: string[]; model: string | null; note: string | null };

/**
 * answerAskQuestion, streamed. Sends sources first, then the answer as it's written, then the
 * checked result. Unknown citations mark the answer unverified; with no sources, no AI is called.
 */
export async function* answerAskQuestion(actor: Actor, u: AiUser, prep: Prepared): AsyncGenerator<AskEvent> {
  const packet = sourcesPacket(prep.sources);
  yield { type: "meta", conversationId: prep.conversationId, sources: [...packet.byRef.entries()].map(([ref, s]) => ({ ref, type: s.type, title: s.title, date: s.date, href: s.href })), coverage: prep.coverage, plan: prep.plan };
  const db = getDb();
  const save = async (status: "answered" | "insufficient" | "unverified" | "sources", text: string, refs: string[], model: string | null) => {
    const citations: AskCitation[] = refs.map((ref) => ({ ref, type: packet.byRef.get(ref)!.type, id: packet.byRef.get(ref)!.id, date: packet.byRef.get(ref)!.date }));
    const [m] = await db.insert(askMessages).values({ conversationId: prep.conversationId, role: "assistant", content: text, citations, coverage: prep.coverage, status: status === "sources" ? "unverified" : status, model }).returning({ id: askMessages.id });
    return m.id;
  };
  if (!prep.sources.length) {
    const text = "I couldn't find anything you can see in TrueZehn that answers this. Try other words, a wider time range, or check that the work was logged.";
    yield { type: "done", messageId: await save("insufficient", text, [], null), status: "insufficient", text, refs: [], model: null, note: null };
    return;
  }
  const listing = (why: string) => {
    const refs = [...packet.byRef.keys()].slice(0, 6);
    return { text: `${why} These are the records that match best:\n${refs.map((r) => `- ${packet.byRef.get(r)!.title} (${packet.byRef.get(r)!.date}) [${r}]`).join("\n")}`, refs };
  };
  if (!aiConfigured()) {
    const l = listing("AI isn't available on this deploy, so here's what search found.");
    yield { type: "done", messageId: await save("sources", l.text, l.refs, null), status: "sources", text: l.text, refs: l.refs, model: null, note: null };
    return;
  }
  const gate = await aiGate(u);
  if (!gate.allowed) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "ask", model: null, status: "blocked", detail: gate.reason });
    const l = listing(`${gate.reason}`);
    yield { type: "done", messageId: await save("sources", l.text, l.refs, null), status: "sources", text: l.text, refs: l.refs, model: null, note: null };
    return;
  }
  let text = "";
  try {
    for await (const ev of streamModel({ system: ANSWER_SYSTEM, user: answerUser(prep.question, packet, prep.history), maxTokens: 700, userId: u.id })) {
      if ("text" in ev) {
        text += ev.text;
        yield { type: "delta", text: ev.text };
      } else {
        const checked = checkAnswer(text, packet.byRef);
        await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "ask", model: ev.model, status: checked.status === "unverified" ? "rejected" : "ok", inputTokens: ev.inputTokens, outputTokens: ev.outputTokens, detail: checked.status === "unverified" ? "Answer cited no source or an unknown one." : undefined });
        const note = checked.status === "unverified" ? "Some of this answer couldn't be matched to a source, so treat it with care and check the sources." : null;
        yield { type: "done", messageId: await save(checked.status, checked.text, checked.refs, ev.model), status: checked.status, text: checked.text, refs: checked.refs, model: ev.model, note };
      }
    }
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "ask", model: null, status: "error", detail: String(e).slice(0, 200) });
    const l = listing("The AI service didn't respond.");
    yield { type: "done", messageId: await save("sources", l.text, l.refs, null), status: "sources", text: l.text, refs: l.refs, model: null, note: null };
  }
}

// History and saved answers ---------------------------------------------------------------------

export async function listConversations(actor: Actor) {
  return getDb().select({ id: askConversations.id, title: askConversations.title, updatedAt: askConversations.updatedAt }).from(askConversations).where(eq(askConversations.memberId, actor.memberId)).orderBy(desc(askConversations.updatedAt)).limit(50);
}

export async function savedAnswers(actor: Actor) {
  return getDb()
    .select({ id: askMessages.id, conversationId: askMessages.conversationId, content: askMessages.content, savedAt: askMessages.savedAt, title: askConversations.title })
    .from(askMessages)
    .innerJoin(askConversations, eq(askConversations.id, askMessages.conversationId))
    .where(and(eq(askConversations.memberId, actor.memberId), isNotNull(askMessages.savedAt)))
    .orderBy(desc(askMessages.savedAt))
    .limit(50);
}

/**
 * A conversation with citations re-resolved for the reader now: a cited record the reader can no
 * longer see is shown as unavailable, never with its title.
 */
export async function getConversation(actor: Actor, id: string) {
  const c = await ownConversation(actor, id);
  const msgs = await getDb().select().from(askMessages).where(eq(askMessages.conversationId, c.id)).orderBy(asc(askMessages.createdAt));
  const cited = msgs.flatMap((m) => m.citations);
  const visible = await resolveCitations(actor, cited);
  return { conversation: c, messages: msgs.map((m) => ({ ...m, sources: m.citations.map((ct) => ({ ...ct, ...(visible.get(`${ct.type}:${ct.id}`) ?? { title: null, href: null }) })) })) };
}

async function resolveCitations(actor: Actor, cited: AskCitation[]): Promise<Map<string, { title: string; href: string }>> {
  const byType = new Map<SourceType, string[]>();
  for (const c of cited) byType.set(c.type, [...(byType.get(c.type) ?? []), c.id]);
  const out = new Map<string, { title: string; href: string }>();
  for (const [type, ids] of byType) {
    for (const s of await fetchByIds(actor, type, [...new Set(ids)])) out.set(`${s.type}:${s.id}`, { title: s.title, href: `/w/${actor.workspaceSlug}${s.href}` });
  }
  return out;
}

export async function setSaved(actor: Actor, messageId: string, saved: boolean): Promise<void> {
  const db = getDb();
  const [m] = await db
    .select({ id: askMessages.id })
    .from(askMessages)
    .innerJoin(askConversations, eq(askConversations.id, askMessages.conversationId))
    .where(and(eq(askMessages.id, messageId), eq(askConversations.memberId, actor.memberId), eq(askMessages.role, "assistant")))
    .limit(1);
  if (!m) throw new ServiceError("That answer doesn't exist.");
  await db.update(askMessages).set({ savedAt: saved ? new Date() : null }).where(eq(askMessages.id, m.id));
}

export async function deleteConversation(actor: Actor, id: string): Promise<void> {
  await getDb().delete(askConversations).where(and(eq(askConversations.id, id), eq(askConversations.memberId, actor.memberId)));
}

/** For "Save as memory" (FR-054): the answer and the cited records the asker can still see. */
export async function answerForMemory(actor: Actor, messageId: string) {
  const db = getDb();
  const [m] = await db
    .select({ content: askMessages.content, citations: askMessages.citations, conversationId: askMessages.conversationId, title: askConversations.title })
    .from(askMessages)
    .innerJoin(askConversations, eq(askConversations.id, askMessages.conversationId))
    .where(and(eq(askMessages.id, messageId), eq(askConversations.memberId, actor.memberId), eq(askMessages.role, "assistant")))
    .limit(1);
  if (!m) return null;
  const visible = await resolveCitations(actor, m.citations);
  const text = m.content.replace(/\[(S\d{1,2})\]/g, (_, ref: string) => {
    const c = m.citations.find((x) => x.ref === ref);
    const v = c ? visible.get(`${c.type}:${c.id}`) : undefined;
    return v ? `(${v.title})` : "";
  });
  const evidence = m.citations
    .filter((c) => visible.has(`${c.type}:${c.id}`))
    .flatMap((c) => (c.type === "activity" || c.type === "learning" || c.type === "goal" ? [`${c.type}:${c.id}`] : []));
  return { title: m.title, text, evidence };
}
