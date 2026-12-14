import "server-only";
import { listProjects, myTeams } from "@/server/activity/service";
import { actorToday } from "@/server/checkins/service";
import type { Actor } from "@/server/workspaces/service";

export async function questionFormOptions(actor: Actor) {
  const [teams, projects, { tz }] = await Promise.all([myTeams(actor), listProjects(actor), actorToday(actor)]);
  return { teams, projects: projects.map((p) => ({ id: p.id, name: p.name })), tz };
}
