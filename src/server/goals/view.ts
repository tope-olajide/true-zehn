import "server-only";
import { can } from "@/server/authz/policy";
import { listTeams } from "@/server/teams/service";
import type { Actor } from "@/server/workspaces/service";
import { goalPeopleOptions } from "./service";

/** People and teams for the goal form: your teams, or every visible team for admins. */
export async function goalFormOptions(actor: Actor) {
  const [people, teams] = await Promise.all([goalPeopleOptions(actor), listTeams(actor)]);
  const admin = can(actor.role, "teams.manageAny");
  return { people, teams: teams.filter((t) => admin || t.myRole).map((t) => ({ id: t.id, name: t.name })), allTeams: teams.map((t) => ({ id: t.id, name: t.name })) };
}
