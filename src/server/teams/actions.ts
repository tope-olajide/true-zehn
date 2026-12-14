"use server";

import { redirect } from "next/navigation";
import { toActionError, zodFieldErrors, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { teamSchema } from "./schema";
import {
  addTeamMember,
  createTeam,
  deleteTeam,
  joinTeam,
  leaveTeam,
  removeTeamMember,
  setTeamMemberRole,
  updateTeam,
} from "./service";

function teamValues(formData: FormData) {
  return {
    name: str(formData, "name"),
    description: str(formData, "description"),
    visibility: str(formData, "visibility") || "open",
    parentTeamId: str(formData, "parentTeamId"),
  };
}

export async function createTeamAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = teamValues(formData);
  const parsed = teamSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
  let href: string;
  try {
    const actor = await actorFromForm(formData);
    const team = await createTeam(actor, parsed.data);
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/people/teams/${team.slug}`;
  } catch (e) {
    return toActionError(e, values);
  }
  redirect(href);
}

export async function updateTeamAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = teamValues(formData);
  const parsed = teamSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
  let href: string;
  try {
    const actor = await actorFromForm(formData);
    const { slug } = await updateTeam(actor, str(formData, "teamId"), parsed.data);
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/people/teams/${slug}?saved=1`;
  } catch (e) {
    return toActionError(e, values);
  }
  redirect(href);
}

export async function deleteTeamAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  let href: string;
  try {
    const actor = await actorFromForm(formData);
    await deleteTeam(actor, str(formData, "teamId"));
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/people`;
  } catch (e) {
    return toActionError(e);
  }
  redirect(href);
}

/** Join, leave, add, remove, promote: small forms that report errors inline. */
export async function teamMembershipAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const op = str(formData, "op");
  const teamId = str(formData, "teamId");
  const memberId = str(formData, "memberId");
  try {
    const actor = await actorFromForm(formData);
    if (op === "join") await joinTeam(actor, teamId);
    else if (op === "leave") await leaveTeam(actor, teamId);
    else if (op === "add") {
      if (!memberId) return { fieldErrors: { memberId: "Choose someone to add." } };
      await addTeamMember(actor, teamId, memberId, str(formData, "role") === "lead" ? "lead" : "member");
    } else if (op === "remove") await removeTeamMember(actor, teamId, memberId);
    else if (op === "lead" || op === "member") await setTeamMemberRole(actor, teamId, memberId, op);
    else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
