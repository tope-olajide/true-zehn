import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { visibleTo } from "@/server/activity/service";
import { aiConfigured, callModel } from "@/server/ai/gateway";
import { aiGate, recordUsage } from "@/server/ai/usage";
import { getDb } from "@/server/db";
import { activities, discoveryDismissals, discoveryPhrases, expertiseOptins, goals, learningItems, memoryRecords, startHerePacks, teamMembers, teams, user, workspaceMembers, type PackSection } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { parseTopics } from "@/server/library/rules";
import type { Actor } from "@/server/workspaces/service";
import { discoveryCandidates, expertiseMap, PACK_SYSTEM, packPrompt, parseIntro, parsePhrases, PHRASE_SYSTEM, radar, type Discovery } from "./rules";

type AiUser = { id: string; isOwner: boolean };
const DAY = 86_400_000;

async function myTeamIds(actor: Actor): Promise<string[]> {
  return (await getDb().select({ id: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)))).map((r) => r.id);
}

// Discoveries (FR-053) --------------------------------------------------------------------------

export type DiscoveryView = Discovery & { text: string; model: string | null };

/** Rule-based discoveries for the Morning Brief, from records this person can see. */
export async function discoveriesFor(actor: Actor): Promise<DiscoveryView[]> {
  const db = getDb();
  const teamIds = await myTeamIds(actor);
  const since = new Date(Date.now() - 14 * DAY);
  const [work, mem, lib, dismissed] = await Promise.all([
    db
      .select({ id: activities.id, title: activities.title, kind: activities.kind, actorMemberId: activities.actorMemberId, actorName: user.name, occurredAt: activities.occurredAt, teamId: activities.teamId, resolvedAt: activities.resolvedAt, assigneeMemberId: activities.assigneeMemberId })
      .from(activities)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(visibleTo(actor, teamIds), or(gte(activities.occurredAt, since), and(eq(activities.kind, "blocker"), isNull(activities.resolvedAt)))))
      .orderBy(desc(activities.occurredAt))
      .limit(400),
    db
      .select({ id: memoryRecords.id, title: memoryRecords.title, text: memoryRecords.body })
      .from(memoryRecords)
      .where(and(eq(memoryRecords.workspaceId, actor.workspaceId), eq(memoryRecords.status, "active"), or(eq(memoryRecords.ownerMemberId, actor.memberId), eq(memoryRecords.visibility, "workspace"), teamIds.length ? and(eq(memoryRecords.visibility, "team"), inArray(memoryRecords.teamId, teamIds)) : sql`false`)))
      .orderBy(desc(memoryRecords.createdAt))
      .limit(200),
    db
      .select({ id: learningItems.id, title: learningItems.title, summary: learningItems.summary, excerpt: learningItems.excerpt })
      .from(learningItems)
      .where(and(eq(learningItems.workspaceId, actor.workspaceId), ne(learningItems.ownerMemberId, actor.memberId), or(eq(learningItems.visibility, "workspace"), teamIds.length ? and(eq(learningItems.visibility, "team"), inArray(learningItems.teamId, teamIds)) : sql`false`)))
      .orderBy(desc(learningItems.savedAt))
      .limit(200),
    db.select({ key: discoveryDismissals.key }).from(discoveryDismissals).where(eq(discoveryDismissals.memberId, actor.memberId)),
  ]);
  const candidates = discoveryCandidates({
    me: actor.memberId,
    now: new Date(),
    mine: work.filter((w) => w.actorMemberId === actor.memberId),
    teamWork: work,
    known: [...mem.map((m) => ({ type: "memory" as const, ...m })), ...lib.map((l) => ({ type: "learning" as const, id: l.id, title: l.title, text: l.summary ?? l.excerpt ?? "" }))],
    dismissed: new Set(dismissed.map((d) => d.key)),
    base: `/w/${actor.workspaceSlug}`,
  });
  if (!candidates.length) return [];
  const phrases = await db.select().from(discoveryPhrases).where(and(eq(discoveryPhrases.memberId, actor.memberId), inArray(discoveryPhrases.key, candidates.map((c) => c.key))));
  return candidates.map((c) => {
    const p = phrases.find((x) => x.key === c.key);
    return { ...c, text: p?.text ?? c.title, model: p?.model ?? null };
  });
}

/** phraseDiscovery: one small AI call rewrites new discoveries; cached so each is written once. */
export async function phraseMissing(actor: Actor, u: AiUser, list: DiscoveryView[]): Promise<void> {
  const missing = list.filter((d) => !d.model);
  if (!missing.length || !aiConfigured()) return;
  const gate = await aiGate(u);
  if (!gate.allowed) return;
  try {
    const res = await callModel({ system: PHRASE_SYSTEM, user: `<notices>\n${JSON.stringify(missing.map((m) => m.title))}\n</notices>`, maxTokens: 400, userId: u.id });
    const texts = parsePhrases(res.text, missing);
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "discovery", model: res.model, status: texts.some(Boolean) ? "ok" : "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens });
    const rows = missing.flatMap((m, i) => (texts[i] ? [{ memberId: actor.memberId, key: m.key, text: texts[i]!, model: res.model }] : []));
    if (rows.length) await getDb().insert(discoveryPhrases).values(rows).onConflictDoNothing();
  } catch (e) {
    await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "discovery", model: null, status: "error", detail: String(e).slice(0, 200) });
  }
}

export async function dismissDiscovery(actor: Actor, key: string): Promise<void> {
  if (!/^[a-z_]+(:[0-9a-f-]{36}){1,2}$/.test(key)) throw new ServiceError("Unknown discovery.");
  await getDb().insert(discoveryDismissals).values({ memberId: actor.memberId, key }).onConflictDoNothing();
}

// Blocker radar ----------------------------------------------------------------------------------

export async function blockerRadar(actor: Actor) {
  const teamIds = await myTeamIds(actor);
  const assignee = alias(workspaceMembers, "radar_assignee");
  const assigneeUser = alias(user, "radar_assignee_user");
  const rows = await getDb()
    .select({ id: activities.id, title: activities.title, actorMemberId: activities.actorMemberId, actorName: user.name, assigneeMemberId: activities.assigneeMemberId, assigneeName: assigneeUser.name, teamName: teams.name, occurredAt: activities.occurredAt })
    .from(activities)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(teams, eq(teams.id, activities.teamId))
    .leftJoin(assignee, eq(assignee.id, activities.assigneeMemberId))
    .leftJoin(assigneeUser, eq(assigneeUser.id, assignee.userId))
    .where(and(visibleTo(actor, teamIds), eq(activities.kind, "blocker"), isNull(activities.resolvedAt)))
    .orderBy(activities.occurredAt)
    .limit(300);
  return radar(rows, new Date());
}

// Expertise map (opt-in) ---------------------------------------------------------------------------

export async function myOptin(actor: Actor) {
  const [r] = await getDb().select().from(expertiseOptins).where(eq(expertiseOptins.memberId, actor.memberId)).limit(1);
  return r ?? null;
}

export async function setOptin(actor: Actor, on: boolean, skillsRaw: string): Promise<void> {
  const db = getDb();
  if (!on) return void (await db.delete(expertiseOptins).where(eq(expertiseOptins.memberId, actor.memberId)));
  const skills = parseTopics(skillsRaw);
  await db
    .insert(expertiseOptins)
    .values({ memberId: actor.memberId, workspaceId: actor.workspaceId, skills })
    .onConflictDoUpdate({ target: expertiseOptins.memberId, set: { skills, updatedAt: new Date() } });
}

/** Only opted-in people appear; evidence is shared Library items and memories the viewer can see. */
export async function expertiseFor(actor: Actor) {
  const db = getDb();
  const teamIds = await myTeamIds(actor);
  const opted = await db
    .select({ memberId: expertiseOptins.memberId, skills: expertiseOptins.skills, name: user.name, username: user.username })
    .from(expertiseOptins)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, expertiseOptins.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(expertiseOptins.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active")));
  if (!opted.length) return { topics: [], people: new Map<string, { name: string; username: string | null }>() };
  const ids = opted.map((o) => o.memberId);
  const shared = (vis: typeof learningItems.visibility | typeof memoryRecords.visibility, team: typeof learningItems.teamId | typeof memoryRecords.teamId) => or(eq(vis, "workspace"), teamIds.length ? and(eq(vis, "team"), inArray(team, teamIds)) : sql`false`);
  const [lib, mem] = await Promise.all([
    db.select({ memberId: learningItems.ownerMemberId, topics: learningItems.topics }).from(learningItems).where(and(eq(learningItems.workspaceId, actor.workspaceId), inArray(learningItems.ownerMemberId, ids), shared(learningItems.visibility, learningItems.teamId))).limit(2000),
    db.select({ memberId: memoryRecords.ownerMemberId, topics: memoryRecords.topics }).from(memoryRecords).where(and(eq(memoryRecords.workspaceId, actor.workspaceId), inArray(memoryRecords.ownerMemberId, ids), ne(memoryRecords.status, "archived"), shared(memoryRecords.visibility, memoryRecords.teamId))).limit(2000),
  ]);
  const people = new Map(opted.map((o) => [o.memberId, { name: o.name, username: o.username }]));
  return { topics: expertiseMap(new Map(opted.map((o) => [o.memberId, { name: o.name, skills: o.skills }])), [...lib, ...mem].map((r) => ({ ...r, weight: 1 }))), people };
}

// Start here pack ----------------------------------------------------------------------------------

/**
 * Sections for a scope, using only records everyone in that scope can see: workspace-visible
 * records, plus team-visible ones for a team pack. Never private records, never the asker's own view.
 */
async function packSections(actor: Actor, teamId: string | null): Promise<PackSection[]> {
  const db = getDb();
  const scoped = (vis: typeof memoryRecords.visibility | typeof goals.visibility | typeof learningItems.visibility | typeof activities.visibility, team: typeof memoryRecords.teamId | typeof goals.teamId | typeof learningItems.teamId | typeof activities.teamId) =>
    teamId ? or(eq(vis, "workspace"), and(eq(vis, "team"), eq(team, teamId))) : eq(vis, "workspace");
  const teamFilter = <T extends typeof memoryRecords.teamId | typeof goals.teamId | typeof learningItems.teamId | typeof activities.teamId>(col: T) => (teamId ? or(eq(col, teamId), isNull(col)) : undefined);
  const [decisions, processes, goalRows, reading, shipped, people] = await Promise.all([
    db.select({ id: memoryRecords.id, title: memoryRecords.title, decidedOn: memoryRecords.decidedOn }).from(memoryRecords).where(and(eq(memoryRecords.workspaceId, actor.workspaceId), eq(memoryRecords.type, "decision"), eq(memoryRecords.status, "active"), scoped(memoryRecords.visibility, memoryRecords.teamId), teamFilter(memoryRecords.teamId))).orderBy(desc(memoryRecords.createdAt)).limit(6),
    db.select({ id: memoryRecords.id, title: memoryRecords.title, type: memoryRecords.type }).from(memoryRecords).where(and(eq(memoryRecords.workspaceId, actor.workspaceId), inArray(memoryRecords.type, ["process", "context", "lesson"]), eq(memoryRecords.status, "active"), scoped(memoryRecords.visibility, memoryRecords.teamId), teamFilter(memoryRecords.teamId))).orderBy(desc(memoryRecords.createdAt)).limit(6),
    db.select({ id: goals.id, title: goals.title, progress: goals.progress, status: goals.status }).from(goals).where(and(eq(goals.workspaceId, actor.workspaceId), isNull(goals.archivedAt), ne(goals.status, "done"), scoped(goals.visibility, goals.teamId), teamFilter(goals.teamId))).orderBy(goals.depth, desc(goals.updatedAt)).limit(6),
    db.select({ id: learningItems.id, title: learningItems.title, type: learningItems.type }).from(learningItems).where(and(eq(learningItems.workspaceId, actor.workspaceId), scoped(learningItems.visibility, learningItems.teamId), teamFilter(learningItems.teamId))).orderBy(desc(learningItems.savedAt)).limit(5),
    db.select({ id: activities.id, title: activities.title, occurredAt: activities.occurredAt }).from(activities).where(and(eq(activities.workspaceId, actor.workspaceId), eq(activities.kind, "shipped"), gte(activities.occurredAt, new Date(Date.now() - 30 * DAY)), scoped(activities.visibility, activities.teamId), teamFilter(activities.teamId))).orderBy(desc(activities.occurredAt)).limit(6),
    db
      .select({ memberId: expertiseOptins.memberId, name: user.name, username: user.username, skills: expertiseOptins.skills })
      .from(expertiseOptins)
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, expertiseOptins.memberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(expertiseOptins.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), teamId ? sql`${expertiseOptins.memberId} in (select member_id from team_members where team_id = ${teamId})` : undefined))
      .limit(8),
  ]);
  return [
    { key: "goals", title: "Goals that matter now", items: goalRows.map((g) => ({ type: "goal", id: g.id, title: g.title, detail: `${Math.round(g.progress)}% · ${g.status.replace("_", " ")}` })) },
    { key: "decisions", title: "Decisions to know", items: decisions.map((d) => ({ type: "memory", id: d.id, title: d.title, detail: d.decidedOn })) },
    { key: "how", title: "How we work", items: processes.map((p) => ({ type: "memory", id: p.id, title: p.title, detail: p.type })) },
    { key: "shipped", title: "Recently shipped", items: shipped.map((s) => ({ type: "activity", id: s.id, title: s.title, detail: s.occurredAt.toISOString().slice(0, 10) })) },
    { key: "reading", title: "Worth reading", items: reading.map((r) => ({ type: "learning", id: r.id, title: r.title, detail: r.type })) },
    { key: "people", title: "Who to ask", items: people.map((p) => ({ type: "person", id: p.memberId, title: p.name, detail: p.skills.length ? p.skills.slice(0, 4).join(", ") : null })) },
  ].filter((s) => s.items.length);
}

async function assertScope(actor: Actor, teamId: string | null): Promise<string> {
  if (!teamId) return "your workspace";
  const [t] = await getDb().select({ name: teams.name }).from(teams).innerJoin(teamMembers, eq(teamMembers.teamId, teams.id)).where(and(eq(teams.id, teamId), eq(teamMembers.memberId, actor.memberId))).limit(1);
  if (!t) throw new ServiceError("Only members of a team can open its Start here pack.");
  return t.name;
}

const refsOf = (sections: PackSection[]) => sections.flatMap((s) => s.items.map((it) => ({ section: s.title, ...it }))).map((it, i) => ({ ref: `P${i + 1}`, ...it }));

export async function getPack(actor: Actor, teamId: string | null) {
  const name = await assertScope(actor, teamId);
  const sections = await packSections(actor, teamId);
  const hash = createHash("sha256").update(JSON.stringify(sections)).digest("hex");
  const [saved] = await getDb().select().from(startHerePacks).where(and(eq(startHerePacks.workspaceId, actor.workspaceId), eq(startHerePacks.scopeKey, teamId ?? "workspace"))).limit(1);
  return { name, sections, refs: refsOf(sections), saved: saved ?? null, stale: saved ? saved.inputHash !== hash : true };
}

/** generateStartHerePack: sections are rules-based; the AI writes a cited intro from them. */
export async function generatePack(actor: Actor, u: AiUser, teamId: string | null): Promise<{ ok: boolean; message: string }> {
  const name = await assertScope(actor, teamId);
  const sections = await packSections(actor, teamId);
  if (!sections.length) return { ok: false, message: "There isn't enough shared work, memory or goals yet to build a pack." };
  const hash = createHash("sha256").update(JSON.stringify(sections)).digest("hex");
  const db = getDb();
  const scopeKey = teamId ?? "workspace";
  const [saved] = await db.select({ inputHash: startHerePacks.inputHash, model: startHerePacks.model }).from(startHerePacks).where(and(eq(startHerePacks.workspaceId, actor.workspaceId), eq(startHerePacks.scopeKey, scopeKey))).limit(1);
  if (saved?.inputHash === hash && saved.model) return { ok: true, message: "Nothing changed since the last pack, so no AI call was made." };
  const refs = refsOf(sections);
  let intro: string | null = null;
  let introRefs: { ref: string; type: string; id: string }[] = [];
  let model: string | null = null;
  let message = "Start here pack updated.";
  if (aiConfigured()) {
    const gate = await aiGate(u);
    if (gate.allowed) {
      try {
        const res = await callModel({ system: PACK_SYSTEM, user: packPrompt(name, refs.map((r) => ({ ref: r.ref, section: r.section, title: r.title, detail: r.detail }))), maxTokens: 500, userId: u.id });
        const parsed = parseIntro(res.text, new Set(refs.map((r) => r.ref)));
        await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "start_here", model: res.model, status: parsed.ok ? "ok" : "rejected", inputTokens: res.inputTokens, outputTokens: res.outputTokens });
        if (parsed.ok) {
          intro = parsed.intro;
          introRefs = parsed.cited.map((c) => {
            const r = refs.find((x) => x.ref === c)!;
            return { ref: c, type: r.type, id: r.id };
          });
          model = res.model;
        } else message = "The AI intro didn't pass our citation check; the pack lists the records only.";
      } catch (e) {
        await recordUsage({ workspaceId: actor.workspaceId, userId: u.id, feature: "start_here", model: null, status: "error", detail: String(e).slice(0, 200) });
        message = "The AI service didn't respond; the pack lists the records only.";
      }
    } else message = `${gate.reason} The pack lists the records only.`;
  } else message = "AI isn't available; the pack lists the records only.";
  const values = { workspaceId: actor.workspaceId, teamId, scopeKey, intro, introRefs, sections, model, inputHash: hash, generatedAt: new Date() };
  await db.insert(startHerePacks).values(values).onConflictDoUpdate({ target: [startHerePacks.workspaceId, startHerePacks.scopeKey], set: values });
  return { ok: Boolean(intro), message };
}
