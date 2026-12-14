"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/server/auth/actions";
import { requireUser } from "@/server/auth/session";
import { toActionError, zodFieldErrors, type ActionResult } from "@/server/errors";
import { leaveWorkspace } from "@/server/members/service";
import { isValidTimeZone } from "@/lib/time";
import { actorFromForm, refreshWorkspace, str } from "./action-helpers";
import { createWorkspace } from "./service";
import { updateWorkspaceSettings, workspaceSettingsSchema } from "./settings";

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Use at most 60 characters."),
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone."),
});

export async function createWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const values = { name: String(formData.get("name") ?? ""), timezone: String(formData.get("timezone") ?? "UTC") };
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
  const ws = await createWorkspace({ ...parsed.data, userId: me.id });
  redirect(`/w/${ws.slug}/onboarding`);
}

function settingsValues(formData: FormData) {
  return {
    name: str(formData, "name"),
    timezone: str(formData, "timezone"),
    weekStart: str(formData, "weekStart"),
    dateFormat: str(formData, "dateFormat"),
  };
}

/** Settings → Workspace. Also used by the onboarding Workspace step (which then moves on). */
export async function saveWorkspaceSettingsAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = settingsValues(formData);
  const parsed = workspaceSettingsSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
  let slug: string;
  try {
    const actor = await actorFromForm(formData);
    await updateWorkspaceSettings(actor, parsed.data);
    slug = actor.workspaceSlug;
  } catch (e) {
    return toActionError(e, values);
  }
  refreshWorkspace(slug);
  const next = str(formData, "next");
  if (next === "onboarding") redirect(`/w/${slug}/onboarding?step=team`);
  return { ok: true, values };
}

export async function leaveWorkspaceAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    await leaveWorkspace(await actorFromForm(formData));
  } catch (e) {
    return toActionError(e);
  }
  redirect("/app");
}
