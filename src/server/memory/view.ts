import "server-only";
import { listProjects } from "@/server/activity/service";
import { goalPeopleOptions } from "@/server/goals/service";
import { listTeams } from "@/server/teams/service";
import { can } from "@/server/authz/policy";
import type { Actor } from "@/server/workspaces/service";

/** Teams (yours, or all for admins), projects and people for the memory form. */
export async function memoryFormOptions(actor: Actor) {
  const [teams, projects, people] = await Promise.all([listTeams(actor), listProjects(actor), goalPeopleOptions(actor)]);
  const admin = can(actor.role, "teams.manageAny");
  return {
    teams: teams.filter((t) => admin || t.myRole).map((t) => ({ id: t.id, label: t.name })),
    projects: projects.map((p) => ({ id: p.id, label: p.name })),
    people: people.map((p) => ({ id: p.memberId, label: p.name })),
  };
}
