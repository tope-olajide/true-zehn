/**
 * Memory rules (pure): record templates, plain-text body, permissions, search query cleaning, and
 * grouping. Unit-tested.
 */
import type { MemoryFields, MemoryType } from "../db/schema/memory";

export type TemplateField = { key: string; label: string; hint: string; required?: boolean; rows?: number };

/** Decision and lesson templates come from the UI spec (§5.9); process and context are lighter. */
export const TEMPLATES: Record<MemoryType, { label: string; description: string; fields: TemplateField[] }> = {
  decision: {
    label: "Decision",
    description: "What was decided, why, and what it means.",
    fields: [
      { key: "context", label: "Context", hint: "What situation or question led to this?", rows: 3 },
      { key: "decision", label: "Decision", hint: "What did you decide?", required: true, rows: 2 },
      { key: "alternatives", label: "Alternatives considered", hint: "What else was on the table, and why not?", rows: 3 },
      { key: "rationale", label: "Rationale", hint: "Why this option?", rows: 3 },
      { key: "consequences", label: "Consequences", hint: "What changes, what we accept, what to watch.", rows: 3 },
    ],
  },
  lesson: {
    label: "Lesson",
    description: "Something the team learned and will do differently.",
    fields: [
      { key: "situation", label: "Situation", hint: "Where were we?", rows: 2 },
      { key: "happened", label: "What happened", hint: "The facts, briefly.", rows: 3 },
      { key: "learned", label: "What we learned", hint: "The lesson in a sentence or two.", required: true, rows: 3 },
      { key: "changes", label: "What changes", hint: "What we'll do differently from now on.", rows: 3 },
    ],
  },
  process: {
    label: "Process",
    description: "How the team does something (a checklist, a runbook).",
    fields: [
      { key: "when", label: "When to use it", hint: "The trigger or situation.", rows: 2 },
      { key: "steps", label: "Steps", hint: "One per line.", required: true, rows: 6 },
    ],
  },
  context: {
    label: "Context",
    description: "Background worth remembering: a fact, a constraint, a glossary entry.",
    fields: [{ key: "details", label: "Details", hint: "What should a newcomer know?", required: true, rows: 5 }],
  },
};

export const TYPE_LABELS: Record<MemoryType, string> = { decision: "Decision", lesson: "Lesson", process: "Process", context: "Context" };

/** Keeps only the template's fields, trimmed and capped. Returns the first missing required field. */
export function cleanFields(type: MemoryType, raw: Record<string, unknown>): { fields: MemoryFields; missing: string | null } {
  const fields: MemoryFields = {};
  let missing: string | null = null;
  for (const f of TEMPLATES[type].fields) {
    const v = typeof raw[f.key] === "string" ? (raw[f.key] as string).trim().slice(0, 4000) : "";
    if (v) fields[f.key] = v;
    else if (f.required && !missing) missing = f.key;
  }
  return { fields, missing };
}

/** The fields as labelled plain text: used for search, exports and AI context. */
export function composeBody(type: MemoryType, fields: MemoryFields): string {
  return TEMPLATES[type].fields
    .filter((f) => fields[f.key])
    .map((f) => `${f.label}: ${fields[f.key]}`)
    .join("\n\n");
}

/** One-line summary for lists: the decision itself, the lesson, the steps or the details. */
export function headlineOf(type: MemoryType, fields: MemoryFields): string {
  const key = { decision: "decision", lesson: "learned", process: "when", context: "details" }[type];
  const v = fields[key] ?? Object.values(fields)[0] ?? "";
  return v.replace(/\s+/g, " ").slice(0, 220);
}

export type MemoryAccess = { ownerMemberId: string; visibility: "private" | "team" | "workspace"; teamId: string | null };
export type MemoryViewer = { memberId: string; teamIds: Set<string>; leadOf: Set<string>; isAdmin: boolean; canWrite: boolean };

export function canSeeMemory(v: Pick<MemoryViewer, "memberId" | "teamIds">, m: MemoryAccess): boolean {
  if (m.ownerMemberId === v.memberId) return true;
  if (m.visibility === "workspace") return true;
  return m.visibility === "team" && m.teamId !== null && v.teamIds.has(m.teamId);
}

/** The owner, a lead of the record's team, or an admin may edit, supersede or archive. */
export function canManageMemory(v: MemoryViewer, m: MemoryAccess): boolean {
  if (!v.canWrite || !canSeeMemory(v, m)) return false;
  return m.ownerMemberId === v.memberId || v.isAdmin || (m.teamId !== null && v.leadOf.has(m.teamId));
}

/** The new record must reach everyone who could see the one it replaces, or they'd follow a dead link. */
export function supersedeVisibilityOk(next: MemoryAccess, prev: MemoryAccess): boolean {
  const rank = { private: 0, team: 1, workspace: 2 } as const;
  if (rank[next.visibility] < rank[prev.visibility]) return false;
  return !(prev.visibility === "team" && next.visibility === "team" && prev.teamId !== next.teamId);
}

/** Search text → safe input for websearch_to_tsquery: printable, collapsed, capped. */
export function cleanQuery(q: string): string {
  return q.replace(/[^\p{L}\p{N}\s"'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

export type GroupBy = "none" | "project" | "topic" | "month";

export function groupRecords<T extends { projectName: string | null; topics: string[]; decidedOn: string | null; createdAt: Date }>(rows: T[], by: GroupBy): { key: string; rows: T[] }[] {
  if (by === "none") return [{ key: "", rows }];
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const keys = by === "project" ? [r.projectName ?? "No project"] : by === "topic" ? (r.topics.length ? r.topics : ["No topic"]) : [(r.decidedOn ?? r.createdAt.toISOString()).slice(0, 7)];
    for (const k of keys) groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const entries = [...groups.entries()].map(([key, rows]) => ({ key, rows }));
  return by === "month" ? entries.sort((a, b) => b.key.localeCompare(a.key)) : entries.sort((a, b) => (a.key.startsWith("No ") ? 1 : b.key.startsWith("No ") ? -1 : a.key.localeCompare(b.key)));
}

/** Follows supersedes links both ways, oldest first, guarding against cycles. */
export function supersedeChain<T extends { id: string; supersedesId: string | null }>(all: T[], id: string): T[] {
  const byId = new Map(all.map((r) => [r.id, r]));
  const nextOf = new Map(all.filter((r) => r.supersedesId).map((r) => [r.supersedesId!, r]));
  const seen = new Set<string>();
  let start = byId.get(id);
  while (start?.supersedesId && byId.has(start.supersedesId) && !seen.has(start.id)) {
    seen.add(start.id);
    start = byId.get(start.supersedesId);
  }
  const chain: T[] = [];
  seen.clear();
  for (let cur = start; cur && !seen.has(cur.id); cur = nextOf.get(cur.id)) {
    seen.add(cur.id);
    chain.push(cur);
  }
  return chain;
}
