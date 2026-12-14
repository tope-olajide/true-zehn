"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { onboardingSteps } from "@/modules/registry";
import { can } from "@/server/authz/policy";
import { toActionError, zodFieldErrors, type ActionResult } from "@/server/errors";
import { createTeam, joinTeam } from "@/server/teams/service";
import { teamSchema } from "@/server/teams/schema";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { completeOnboarding, setJobRole } from "@/server/workspaces/settings";
import { ensureSchedules } from "@/server/schedules/engine";
import type { Actor } from "@/server/workspaces/service";
import { JOB_ROLES, profileSchema, profileValues } from "@/server/members/schema";
import { getMyProfile, updateMyProfile } from "@/server/members/service";

function nextStepHref(actor: Actor, current: string): string {
  const steps = onboardingSteps({ includeWorkspace: can(actor.role, "workspace.update") });
  const i = steps.findIndex((s) => s.id === current);
  const next = steps[i + 1]?.id ?? "done";
  return `/w/${actor.workspaceSlug}/onboarding?step=${next}`;
}

/** Team step: create a team, join an open one, or skip. */
export async function onboardingTeamAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const mode = str(formData, "mode");
  const values = { name: str(formData, "name"), visibility: str(formData, "visibility") || "open", teamId: str(formData, "teamId") };
  let href: string;
  try {
    const actor = await actorFromForm(formData);
    if (mode === "create") {
      const parsed = teamSchema.safeParse({ ...values, description: "", parentTeamId: "" });
      if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
      await createTeam(actor, parsed.data);
    } else if (mode === "join") {
      if (!values.teamId) return { fieldErrors: { teamId: "Choose a team to join." }, values };
      await joinTeam(actor, values.teamId);
    }
    refreshWorkspace(actor.workspaceSlug);
    href = nextStepHref(actor, "team");
  } catch (e) {
    return toActionError(e, values);
  }
  redirect(href);
}

const roleSchema = z.object({ jobRole: z.enum(Object.keys(JOB_ROLES) as [keyof typeof JOB_ROLES], "Choose the closest match.") });

export async function onboardingRoleAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = { jobRole: str(formData, "jobRole") };
  const parsed = roleSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };
  let href: string;
  try {
    const actor = await actorFromForm(formData);
    await setJobRole(actor, parsed.data.jobRole);
    href = nextStepHref(actor, "role");
  } catch (e) {
    return toActionError(e, values);
  }
  redirect(href);
}

/** About you: time zone and working hours (keeps title, bio and manager as they are). */
export async function onboardingProfileAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = profileValues(formData);
  const shown = { ...values, days: values.days.join(",") };
  let href: string;
  try {
    const actor = await actorFromForm(formData);
    const current = await getMyProfile(actor);
    const parsed = profileSchema.safeParse({
      ...values,
      title: values.title || current?.title || "",
      bio: current?.bio ?? "",
      managerMemberId: current?.managerMemberId ?? "",
      locale: current?.locale ?? "",
    });
    if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values: shown };
    await updateMyProfile(actor, parsed.data);
    href = nextStepHref(actor, "profile");
  } catch (e) {
    return toActionError(e, shown);
  }
  redirect(href);
}

export async function finishOnboardingAction(formData: FormData): Promise<void> {
  const actor = await actorFromForm(formData);
  await completeOnboarding(actor);
  await ensureSchedules(actor.memberId);
  refreshWorkspace(actor.workspaceSlug);
  redirect(`/w/${actor.workspaceSlug}/today`);
}
