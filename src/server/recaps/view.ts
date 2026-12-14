import "server-only";
import { listProjects, myTeams } from "@/server/activity/service";
import { fetchByIds } from "@/server/ask/search";
import type { SourceType } from "@/server/db/schema/ask";
import type { EvidenceRef } from "@/server/db/schema/recaps";
import { goalPeopleOptions } from "@/server/goals/service";
import { listTeams } from "@/server/teams/service";
import type { Actor } from "@/server/workspaces/service";

export async function builderOptions(actor: Actor) {
  const [mine, all, projects, people] = await Promise.all([myTeams(actor), listTeams(actor), listProjects(actor), goalPeopleOptions(actor)]);
  return { teams: mine, allTeams: all.map((t) => ({ id: t.id, name: t.name })), projects: projects.map((p) => ({ id: p.id, name: p.name })), people: people.filter((p) => p.memberId !== actor.memberId).map((p) => ({ id: p.memberId, name: p.name })) };
}

/** Titles for evidence, resolved against the reader's own access (never shown otherwise). */
export async function evidenceTitles(actor: Actor, refs: EvidenceRef[]): Promise<Map<string, string>> {
  const by = new Map<SourceType, string[]>();
  for (const r of refs) by.set(r.type, [...new Set([...(by.get(r.type) ?? []), r.id])]);
  const out = new Map<string, string>();
  for (const [t, ids] of by) for (const s of await fetchByIds(actor, t, ids.slice(0, 200))) out.set(`${s.type}:${s.id}`, s.title);
  return out;
}
