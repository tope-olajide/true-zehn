import { emitEvent } from "@/server/api/webhooks";
import "server-only";
import { and, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { visibleTo } from "@/server/activity/service";
import { audit } from "@/server/audit";
import { assertCan, can, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { activities, learningItems, memoryEvidence, memoryRecords, projects, teamMembers, teams, user, workspaceMembers, type EvidenceType, type MemoryType } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { visibleGoals } from "@/server/goals/service";
import { canSeeItem } from "@/server/library/rules";
import { notify } from "@/server/notifications/emit";
import type { Actor } from "@/server/workspaces/service";
import { canManageMemory, canSeeMemory, cleanFields, cleanQuery, composeBody, headlineOf, supersedeChain, supersedeVisibilityOk, TYPE_LABELS, type MemoryViewer } from "./rules";

type Row = typeof memoryRecords.$inferSelect;

async function viewerFor(actor: Actor): Promise<MemoryViewer> {
  const rows = await getDb().select({ teamId: teamMembers.teamId, role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.workspaceId, actor.workspaceId), eq(teamMembers.memberId, actor.memberId)));
  return { memberId: actor.memberId, teamIds: new Set(rows.map((r) => r.teamId)), leadOf: new Set(rows.filter((r) => r.role === "lead").map((r) => r.teamId)), isAdmin: can(actor.role, "teams.manageAny"), canWrite: can(actor.role, "content.write") };
}

function visible(actor: Actor, teamIds: string[]): SQL {
  return and(
    eq(memoryRecords.workspaceId, actor.workspaceId),
    or(eq(memoryRecords.ownerMemberId, actor.memberId), eq(memoryRecords.visibility, "workspace"), teamIds.length ? and(eq(memoryRecords.visibility, "team"), inArray(memoryRecords.teamId, teamIds)) : sql`false`),
  )!;
}

async function load(actor: Actor, id: string): Promise<{ m: Row; v: MemoryViewer }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ServiceError("That memory doesn't exist.");
  const v = await viewerFor(actor);
  const [m] = await getDb().select().from(memoryRecords).where(and(eq(memoryRecords.id, id), visible(actor, [...v.teamIds]))).limit(1);
  if (!m || !canSeeMemory(v, m)) throw new ServiceError("That memory doesn't exist or you can't see it.");
  return { m, v };
}

// Evidence: every reference is checked against the reader's own permissions ----------------------

export type EvidenceView = { id: string; type: EvidenceType; refId: string; note: string | null; title: string; href: string; detail: string | null };

/** Resolves evidence refs to titles, dropping anything this actor can't see (FR-048). */
async function resolveEvidence(actor: Actor, v: MemoryViewer, refs: { id: string; type: EvidenceType; refId: string; note: string | null }[]): Promise<EvidenceView[]> {
  const db = getDb();
  const ids = (t: EvidenceType) => refs.filter((r) => r.type === t).map((r) => r.refId);
  const [acts, items, goals] = await Promise.all([
    ids("activity").length ? db.select({ id: activities.id, title: activities.title, kind: activities.kind, at: activities.occurredAt }).from(activities).where(and(inArray(activities.id, ids("activity")), visibleTo(actor, [...v.teamIds]))) : Promise.resolve([]),
    ids("learning").length ? db.select({ id: learningItems.id, title: learningItems.title, ownerMemberId: learningItems.ownerMemberId, visibility: learningItems.visibility, teamId: learningItems.teamId, type: learningItems.type }).from(learningItems).where(and(inArray(learningItems.id, ids("learning")), eq(learningItems.workspaceId, actor.workspaceId))) : Promise.resolve([]),
    ids("goal").length ? visibleGoals(actor, { archived: "any" }) : Promise.resolve([]),
  ]);
  const base = `/w/${actor.workspaceSlug}`;
  return refs.flatMap((r): EvidenceView[] => {
    if (r.type === "activity") {
      const a = acts.find((x) => x.id === r.refId);
      return a ? [{ ...r, title: a.title, href: `${base}/activity/${a.id}`, detail: `${a.kind} · ${a.at.toISOString().slice(0, 10)}` }] : [];
    }
    if (r.type === "learning") {
      const i = items.find((x) => x.id === r.refId);
      return i && canSeeItem(v, i) ? [{ ...r, title: i.title, href: `${base}/library/${i.id}`, detail: i.type }] : [];
    }
    const g = goals.find((x) => x.id === r.refId);
    return g ? [{ ...r, title: g.title, href: `${base}/goals/${g.id}`, detail: `goal · ${Math.round(g.progress)}%` }] : [];
  });
}

async function assertCanSeeRef(actor: Actor, v: MemoryViewer, type: EvidenceType, refId: string): Promise<string> {
  const [r] = await resolveEvidence(actor, v, [{ id: "x", type, refId, note: null }]);
  if (!r) throw new ServiceError("That record doesn't exist or you can't see it.", "evidence");
  return r.title;
}

// Create, edit, supersede --------------------------------------------------------------------------

export type MemoryInput = {
  type: MemoryType;
  title: string;
  fields: Record<string, unknown>;
  teamId: string | null;
  projectId: string | null;
  visibility: "private" | "team" | "workspace";
  topics: string[];
  decidedOn: string | null;
  reviewOn: string | null;
  ownerMemberId: string | null;
  evidence: { type: EvidenceType; refId: string }[];
  supersedesId: string | null;
  source: { type: EvidenceType; id: string } | null;
};

async function validate(actor: Actor, v: MemoryViewer, input: MemoryInput, current?: Row) {
  if (input.title.length < 3 || input.title.length > 160) throw new ServiceError("Use 3 to 160 characters.", "title");
  const { fields, missing } = cleanFields(input.type, input.fields);
  if (missing) throw new ServiceError("This field is needed for this kind of record.", missing);
  if (input.teamId && !v.teamIds.has(input.teamId) && !v.isAdmin && input.teamId !== current?.teamId) throw new ServiceError("Choose one of your teams.", "teamId");
  if (input.visibility === "team" && !input.teamId) throw new ServiceError("Choose a team, or share with the whole workspace.", "visibility");
  if (input.projectId) {
    const [p] = await getDb().select({ id: projects.id }).from(projects).where(and(eq(projects.id, input.projectId), eq(projects.workspaceId, actor.workspaceId))).limit(1);
    if (!p) throw new ServiceError("Choose a project from this workspace.", "projectId");
  }
  if (input.decidedOn && input.reviewOn && input.reviewOn < input.decidedOn) throw new ServiceError("The review date must be after the decision date.", "reviewOn");
  let owner = input.ownerMemberId ?? current?.ownerMemberId ?? actor.memberId;
  if (owner !== actor.memberId && owner !== current?.ownerMemberId) {
    const [m] = await getDb()
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.id, owner), eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.memberType, "human")))
      .limit(1);
    if (!m) owner = actor.memberId;
  }
  return { fields, body: composeBody(input.type, fields), owner };
}

/** Records a memory. Only ever called from an explicit person action ("Save as memory", forms). */
export async function createMemory(actor: Actor, input: MemoryInput): Promise<{ id: string }> {
  assertCan(actor.role, "content.write");
  const v = await viewerFor(actor);
  const { fields, body, owner } = await validate(actor, v, input);
  const evidence = [...new Map([...(input.source ? [{ type: input.source.type, refId: input.source.id }] : []), ...input.evidence].map((e) => [`${e.type}:${e.refId}`, e])).values()].slice(0, 20);
  for (const e of evidence) await assertCanSeeRef(actor, v, e.type, e.refId);
  let prev: Row | null = null;
  if (input.supersedesId) {
    prev = (await load(actor, input.supersedesId)).m;
    if (!canManageMemory(v, prev)) throw new ForbiddenError("Only people who manage that record can supersede it.");
    if (prev.type !== input.type) throw new ServiceError("A record is replaced by one of the same kind.", "type");
    if (prev.status === "superseded") throw new ServiceError("That record was already superseded. Supersede the newer one.", "supersedesId");
    if (!supersedeVisibilityOk({ ownerMemberId: owner, visibility: input.visibility, teamId: input.teamId }, prev)) throw new ServiceError("Share the new record at least as widely as the one it replaces.", "visibility");
  }
  const db = getDb();
  const row = await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(memoryRecords)
      .values({
        workspaceId: actor.workspaceId,
        type: input.type,
        title: input.title,
        fields,
        body,
        ownerMemberId: owner,
        teamId: input.teamId,
        projectId: input.projectId,
        visibility: input.visibility,
        topics: input.topics,
        decidedOn: input.decidedOn,
        reviewOn: input.reviewOn,
        supersedesId: prev?.id ?? null,
        sourceType: input.source?.type ?? null,
        sourceId: input.source?.id ?? null,
        createdBy: actor.userId,
      })
      .returning({ id: memoryRecords.id });
    if (evidence.length) await tx.insert(memoryEvidence).values(evidence.map((e) => ({ memoryId: r.id, type: e.type, refId: e.refId, addedBy: actor.userId })));
    if (prev) await tx.update(memoryRecords).set({ status: "superseded", updatedAt: new Date() }).where(eq(memoryRecords.id, prev.id));
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "memory.created", targetType: "memory", targetId: r.id, metadata: { type: input.type, supersedes: prev?.id } });
    return r;
  });
  // Team decisions and lessons reach the team (Team work notifications).
  if (input.teamId && input.visibility !== "private" && (input.type === "decision" || input.type === "lesson")) {
    const recipients = (await db.select({ id: teamMembers.memberId }).from(teamMembers).where(eq(teamMembers.teamId, input.teamId))).map((r) => r.id);
    const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
    await notify({
      workspaceId: actor.workspaceId,
      recipients,
      type: "memory.recorded",
      title: `${me?.name ?? "A teammate"} recorded a ${TYPE_LABELS[input.type].toLowerCase()}${prev ? " (replacing an earlier one)" : ""}`,
      body: input.title,
      path: `/memory/${row.id}`,
      actorMemberId: actor.memberId,
      teamId: input.teamId,
      dedupeKey: `memory:${row.id}`,
      subject: { visibility: input.visibility, teamId: input.teamId, actorMemberId: actor.memberId },
    });
  }
  if (input.visibility === "workspace") await emitEvent(actor.workspaceId, "memory.recorded", { id: row.id, type: input.type, title: input.title, decided_on: input.decidedOn ?? null });
  return row;
}

export async function editMemory(actor: Actor, id: string, input: Omit<MemoryInput, "evidence" | "supersedesId" | "source">): Promise<void> {
  const { m, v } = await load(actor, id);
  if (!canManageMemory(v, m)) throw new ForbiddenError();
  if (input.type !== m.type) throw new ServiceError("A record keeps its type. Create a new one instead.", "type");
  const { fields, body, owner } = await validate(actor, v, { ...input, evidence: [], supersedesId: null, source: null }, m);
  await getDb()
    .update(memoryRecords)
    .set({ title: input.title, fields, body, ownerMemberId: owner, teamId: input.teamId, projectId: input.projectId, visibility: input.visibility, topics: input.topics, decidedOn: input.decidedOn, reviewOn: input.reviewOn, updatedAt: new Date() })
    .where(eq(memoryRecords.id, m.id));
}

export async function setArchived(actor: Actor, id: string, archived: boolean): Promise<void> {
  const { m, v } = await load(actor, id);
  if (!canManageMemory(v, m)) throw new ForbiddenError();
  if (m.status === "superseded" && !archived) return;
  await getDb().update(memoryRecords).set({ status: archived ? "archived" : "active", updatedAt: new Date() }).where(eq(memoryRecords.id, m.id));
}

export async function addEvidence(actor: Actor, id: string, type: EvidenceType, refId: string, note: string | null): Promise<string> {
  const { m, v } = await load(actor, id);
  if (!canManageMemory(v, m)) throw new ForbiddenError();
  const title = await assertCanSeeRef(actor, v, type, refId);
  const db = getDb();
  const [dup] = await db.select({ id: memoryEvidence.id }).from(memoryEvidence).where(and(eq(memoryEvidence.memoryId, m.id), eq(memoryEvidence.type, type), eq(memoryEvidence.refId, refId))).limit(1);
  if (!dup) await db.insert(memoryEvidence).values({ memoryId: m.id, type, refId, note: note?.slice(0, 300) || null, addedBy: actor.userId });
  return title;
}

export async function removeEvidence(actor: Actor, id: string, evidenceId: string): Promise<void> {
  const { m, v } = await load(actor, id);
  if (!canManageMemory(v, m)) throw new ForbiddenError();
  await getDb().delete(memoryEvidence).where(and(eq(memoryEvidence.id, evidenceId), eq(memoryEvidence.memoryId, m.id)));
}

// Read ------------------------------------------------------------------------------------------

export type MemoryFilters = { q: string; type: MemoryType | null; projectId: string | null; topic: string | null; status: "active" | "superseded" | "archived" | "all" };

export async function searchMemory(actor: Actor, f: MemoryFilters) {
  const v = await viewerFor(actor);
  const conds: (SQL | undefined)[] = [visible(actor, [...v.teamIds])];
  if (f.status !== "all") conds.push(eq(memoryRecords.status, f.status));
  if (f.type) conds.push(eq(memoryRecords.type, f.type));
  if (f.projectId) conds.push(eq(memoryRecords.projectId, f.projectId));
  if (f.topic) conds.push(sql`${memoryRecords.topics} @> ${JSON.stringify([f.topic])}::jsonb`);
  const q = cleanQuery(f.q);
  let rank: SQL | null = null;
  if (q) {
    const tsq = sql`websearch_to_tsquery('english', ${q})`;
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    // Full-text match on the generated column, or a substring match for names and short words.
    conds.push(or(sql`"memory_records"."search" @@ ${tsq}`, ilike(memoryRecords.title, like)));
    rank = sql`ts_rank("memory_records"."search", ${tsq})`;
  }
  const rows = await getDb()
    .select({
      id: memoryRecords.id,
      type: memoryRecords.type,
      title: memoryRecords.title,
      fields: memoryRecords.fields,
      status: memoryRecords.status,
      visibility: memoryRecords.visibility,
      topics: memoryRecords.topics,
      decidedOn: memoryRecords.decidedOn,
      reviewOn: memoryRecords.reviewOn,
      createdAt: memoryRecords.createdAt,
      ownerName: user.name,
      teamName: teams.name,
      projectName: projects.name,
      snippet: q ? sql<string>`ts_headline('english', ${memoryRecords.body}, websearch_to_tsquery('english', ${q}), 'MaxWords=24, MinWords=8, StartSel=«, StopSel=»')` : sql<string>`''`,
    })
    .from(memoryRecords)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, memoryRecords.ownerMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(teams, eq(teams.id, memoryRecords.teamId))
    .leftJoin(projects, eq(projects.id, memoryRecords.projectId))
    .where(and(...conds))
    .orderBy(...(rank ? [desc(rank)] : []), desc(memoryRecords.createdAt))
    .limit(150);
  return rows.map((r) => ({ ...r, headline: headlineOf(r.type, r.fields) }));
}

export async function memoryTopics(actor: Actor): Promise<string[]> {
  const v = await viewerFor(actor);
  const rows = await getDb().select({ t: sql<string>`jsonb_array_elements_text(${memoryRecords.topics})` }).from(memoryRecords).where(visible(actor, [...v.teamIds])).limit(2000);
  return [...new Set(rows.map((r) => r.t))].sort().slice(0, 60);
}

export async function getMemory(actor: Actor, id: string) {
  const { m, v } = await load(actor, id);
  const db = getDb();
  const [[owner], team, project, ev, chainRows] = await Promise.all([
    db.select({ name: user.name, username: user.username }).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.id, m.ownerMemberId)).limit(1),
    m.teamId ? db.select({ name: teams.name }).from(teams).where(eq(teams.id, m.teamId)).limit(1) : Promise.resolve([]),
    m.projectId ? db.select({ name: projects.name, slug: projects.slug }).from(projects).where(eq(projects.id, m.projectId)).limit(1) : Promise.resolve([]),
    db.select({ id: memoryEvidence.id, type: memoryEvidence.type, refId: memoryEvidence.refId, note: memoryEvidence.note }).from(memoryEvidence).where(eq(memoryEvidence.memoryId, m.id)),
    // The supersedes trail, limited to records this reader can see.
    db.select({ id: memoryRecords.id, title: memoryRecords.title, supersedesId: memoryRecords.supersedesId, status: memoryRecords.status, createdAt: memoryRecords.createdAt }).from(memoryRecords).where(and(visible(actor, [...v.teamIds]), eq(memoryRecords.type, m.type))).limit(500),
  ]);
  const evidence = await resolveEvidence(actor, v, ev);
  // Relationship explorer: other memories sharing evidence with this one.
  const refIds = ev.map((e) => e.refId);
  const related = refIds.length
    ? (
        await db
          .selectDistinct({ id: memoryRecords.id, title: memoryRecords.title, type: memoryRecords.type, status: memoryRecords.status })
          .from(memoryEvidence)
          .innerJoin(memoryRecords, eq(memoryRecords.id, memoryEvidence.memoryId))
          .where(and(inArray(memoryEvidence.refId, refIds), ne(memoryRecords.id, m.id), visible(actor, [...v.teamIds])))
          .limit(10)
      )
    : [];
  return {
    m,
    ownerName: owner?.name ?? "Former member",
    teamName: team[0]?.name ?? null,
    project: project[0] ?? null,
    evidence,
    hiddenEvidence: ev.length - evidence.length,
    chain: supersedeChain(chainRows, m.id),
    related,
    canManage: canManageMemory(v, m),
  };
}

/** Goal page Decision log: decision memories whose evidence includes this goal. */
export async function decisionsForGoal(actor: Actor, goalId: string) {
  const v = await viewerFor(actor);
  return getDb()
    .select({ id: memoryRecords.id, title: memoryRecords.title, fields: memoryRecords.fields, decidedOn: memoryRecords.decidedOn, status: memoryRecords.status, createdAt: memoryRecords.createdAt })
    .from(memoryEvidence)
    .innerJoin(memoryRecords, eq(memoryRecords.id, memoryEvidence.memoryId))
    .where(and(eq(memoryEvidence.type, "goal"), eq(memoryEvidence.refId, goalId), eq(memoryRecords.type, "decision"), visible(actor, [...v.teamIds])))
    .orderBy(desc(memoryRecords.createdAt))
    .then((rows) => rows.map((r) => ({ ...r, headline: headlineOf("decision", r.fields) })));
}

/** Memories that cite or came from a record (shown as "Remembered in" on its page). */
export async function memoriesForRecord(actor: Actor, type: EvidenceType, refId: string) {
  const v = await viewerFor(actor);
  return getDb()
    .selectDistinct({ id: memoryRecords.id, title: memoryRecords.title, type: memoryRecords.type, status: memoryRecords.status })
    .from(memoryEvidence)
    .innerJoin(memoryRecords, eq(memoryRecords.id, memoryEvidence.memoryId))
    .where(and(eq(memoryEvidence.type, type), eq(memoryEvidence.refId, refId), visible(actor, [...v.teamIds])))
    .limit(20);
}

/** Prefill for "Save as memory" from a source record (explicit conversion). */
export async function prefillFrom(actor: Actor, type: EvidenceType, id: string): Promise<{ title: string; memoryType: MemoryType; fields: Record<string, string>; teamId: string | null; projectId: string | null; visibility: "private" | "team" | "workspace" } | null> {
  const v = await viewerFor(actor);
  const db = getDb();
  if (type === "activity") {
    const [a] = await db
      .select({ title: activities.title, body: activities.body, kind: activities.kind, teamId: activities.teamId, projectId: activities.projectId, visibility: activities.visibility })
      .from(activities)
      .where(and(eq(activities.id, id), visibleTo(actor, [...v.teamIds])))
      .limit(1);
    if (!a) return null;
    const decision = a.kind === "decision";
    return { title: a.title.slice(0, 160), memoryType: decision ? "decision" : "lesson", fields: decision ? { decision: a.title, context: a.body ?? "" } : { happened: [a.title, a.body].filter(Boolean).join("\n\n") }, teamId: a.teamId, projectId: a.projectId, visibility: a.visibility };
  }
  if (type === "learning") {
    const [i] = await db.select().from(learningItems).where(and(eq(learningItems.id, id), eq(learningItems.workspaceId, actor.workspaceId))).limit(1);
    if (!i || !canSeeItem(v, i)) return null;
    return { title: `What we learned from “${i.title.slice(0, 120)}”`, memoryType: "lesson", fields: { learned: i.summary ?? (i.keyIdeas ?? []).map((k) => k.idea).join("\n") ?? "", situation: i.notes ?? "" }, teamId: i.teamId, projectId: i.projectId, visibility: i.visibility };
  }
  const g = (await visibleGoals(actor, { archived: "any" })).find((x) => x.id === id);
  if (!g) return null;
  return { title: `Decision for “${g.title.slice(0, 120)}”`, memoryType: "decision", fields: { context: `Goal: ${g.title} (${Math.round(g.progress)}%)` }, teamId: g.teamId, projectId: null, visibility: g.visibility };
}

/** Items to cite as evidence when writing a memory: recent visible work, your library, visible goals. */
export async function evidenceOptions(actor: Actor) {
  const v = await viewerFor(actor);
  const db = getDb();
  const [acts, items, goals] = await Promise.all([
    db.select({ id: activities.id, title: activities.title, kind: activities.kind }).from(activities).where(visibleTo(actor, [...v.teamIds])).orderBy(desc(activities.occurredAt)).limit(40),
    db.select({ id: learningItems.id, title: learningItems.title, ownerMemberId: learningItems.ownerMemberId, visibility: learningItems.visibility, teamId: learningItems.teamId }).from(learningItems).where(eq(learningItems.workspaceId, actor.workspaceId)).orderBy(desc(learningItems.savedAt)).limit(80),
    visibleGoals(actor),
  ]);
  return {
    activity: acts.map((a) => ({ id: a.id, label: `${a.kind}: ${a.title}` })),
    learning: items.filter((i) => canSeeItem(v, i)).slice(0, 40).map((i) => ({ id: i.id, label: i.title })),
    goal: goals.slice(0, 40).map((g) => ({ id: g.id, label: g.title })),
  };
}
