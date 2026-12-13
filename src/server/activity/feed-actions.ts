"use server";

import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { actorFor } from "@/server/workspaces/context";
import { createProject, deleteView, jumpTargets, saveView, updateProject } from "./feed";
import { parseFilters, toQuery } from "./filters";

export async function saveViewAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const name = str(fd, "name");
  if (name.length < 2 || name.length > 40) return { fieldErrors: { name: "Name it in 2 to 40 characters." } };
  try {
    const actor = await actorFromForm(fd);
    // Normalise through the parser so only valid filters are ever stored.
    const query = toQuery(parseFilters(new URLSearchParams(str(fd, "query"))));
    await saveView(actor, name, query);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function deleteViewAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    await deleteView(actor, str(fd, "id"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createProjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const values = { name: str(fd, "name"), description: str(fd, "description"), teamId: str(fd, "teamId") };
  if (values.name.length < 2 || values.name.length > 60) return { fieldErrors: { name: "Use 2 to 60 characters." }, values };
  if (values.description.length > 280) return { fieldErrors: { description: "Use at most 280 characters." }, values };
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const { slug } = await createProject(actor, { name: values.name, description: values.description || null, teamId: optional(fd, "teamId") });
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/projects/${slug}`;
  } catch (e) {
    return toActionError(e, values);
  }
  redirect(href);
}

export async function updateProjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const name = str(fd, "name");
  const description = str(fd, "description");
  if (name.length < 2 || name.length > 60) return { fieldErrors: { name: "Use 2 to 60 characters." } };
  if (description.length > 280) return { fieldErrors: { description: "Use at most 280 characters." } };
  try {
    const actor = await actorFromForm(fd);
    await updateProject(actor, str(fd, "projectId"), { name, description: description || null, status: str(fd, "status") === "archived" ? "archived" : "active" });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/** Jump menu: teams, people and projects, loaded when the menu opens. */
export async function jumpTargetsAction(slug: string) {
  const actor = await actorFor(slug);
  return actor ? jumpTargets(actor) : { teams: [], people: [], projects: [], goals: [] };
}
