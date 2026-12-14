"use server";

import { toActionError, zodFieldErrors, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { captureSchema } from "./schema";
import { listMembers } from "@/server/members/service";
import { actorFor } from "@/server/workspaces/context";
import { addFocus, captureActivity, getEvidence, listProjects, myTeams, recentForLinking, setBriefItemState, setResolved, updateFocus } from "./service";

const FIELDS = ["kind", "title", "body", "url", "teamId", "projectId", "newProjectName", "visibility", "assigneeMemberId", "dueOn", "followsUpId", "idempotencyKey"] as const;

export async function captureAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = Object.fromEntries(FIELDS.map((f) => [f, str(formData, f)])) as Record<(typeof FIELDS)[number], string>;
  const parsed = captureSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
  try {
    const actor = await actorFromForm(formData);
    await captureActivity(actor, parsed.data);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e, values);
  }
}

/** Brief item controls: reviewed, dismissed (with optional reason), clear, resolve, reopen. */
export async function briefItemAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const op = str(formData, "op");
  const id = str(formData, "activityId");
  try {
    const actor = await actorFromForm(formData);
    if (op === "reviewed" || op === "dismissed") await setBriefItemState(actor, id, op, str(formData, "reason").slice(0, 200) || null);
    else if (op === "clear") await setBriefItemState(actor, id, null, null);
    else if (op === "resolve" || op === "reopen") await setResolved(actor, id, op === "resolve");
    else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function focusAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const op = str(formData, "op");
  try {
    const actor = await actorFromForm(formData);
    if (op === "add") {
      const text = str(formData, "text");
      if (text.length < 2) return { fieldErrors: { text: "Write a few words." } };
      if (text.length > 140) return { fieldErrors: { text: "Use at most 140 characters." } };
      await addFocus(actor, text);
    } else if (op === "done" || op === "undone" || op === "up" || op === "down" || op === "delete") {
      await updateFocus(actor, str(formData, "focusId"), op);
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export type CaptureOptions = {
  teams: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  people: { memberId: string; name: string; username: string | null }[];
  recent: { id: string; title: string }[];
};

/** Loaded when the capture dialog opens, so ordinary page views make no extra queries. */
export async function captureOptionsAction(slug: string): Promise<CaptureOptions | { error: string }> {
  const actor = await actorFor(slug);
  if (!actor) return { error: "You're not a member of this workspace." };
  const [teams, projects, members, recent] = await Promise.all([myTeams(actor), listProjects(actor), listMembers(actor), recentForLinking(actor)]);
  return {
    teams,
    projects,
    people: members.filter((m) => m.status === "active" && m.memberId !== actor.memberId).map((m) => ({ memberId: m.memberId, name: m.name, username: m.username })),
    recent,
  };
}

/** Evidence drawer contents, loaded on open. Null when the item doesn't exist or isn't visible. */
export async function evidenceAction(slug: string, id: string) {
  const actor = await actorFor(slug);
  if (!actor || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return getEvidence(actor, id);
}
