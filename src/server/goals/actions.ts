"use server";

import { redirect } from "next/navigation";
import { goalCadences, goalStatuses, goalTypes, type GoalCadence, type GoalStatus, type GoalType, type GoalVisibility, type ProgressMode } from "@/server/db/schema/goals";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { saveGoalImage } from "./images";
import {
  addContributor,
  addMilestone,
  createGoal,
  editGoal,
  linkActivity,
  milestoneOp,
  postUpdate,
  removePerson,
  setArchived,
  setFollowing,
  setStakeholderTeams,
  unlinkActivity,
  type GoalInput,
} from "./service";

export type GoalFormState = ActionResult & { message?: string };

const UUID = /^[0-9a-f-]{36}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function num(fd: FormData, name: string): number | null {
  const v = str(fd, name);
  if (!v) return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function date(fd: FormData, name: string): string | null {
  const v = str(fd, name);
  return DATE.test(v) ? v : null;
}

function goalInput(fd: FormData): GoalInput {
  const type = str(fd, "type") as GoalType;
  const vis = str(fd, "visibility") as GoalVisibility;
  const mode = str(fd, "progressMode") as ProgressMode;
  const cadence = str(fd, "cadence") as GoalCadence;
  const parent = optional(fd, "parentId");
  const team = optional(fd, "teamId");
  return {
    title: str(fd, "title"),
    description: optional(fd, "description"),
    type: goalTypes.includes(type) ? type : "goal",
    parentId: parent && UUID.test(parent) ? parent : null,
    ownerMemberId: str(fd, "ownerMemberId"),
    teamId: team && UUID.test(team) ? team : null,
    visibility: vis === "private" || vis === "workspace" ? vis : "team",
    progressMode: mode === "metric" || mode === "rollup" ? mode : "manual",
    startValue: num(fd, "startValue"),
    targetValue: num(fd, "targetValue"),
    unit: optional(fd, "unit")?.slice(0, 20) ?? null,
    startDate: date(fd, "startDate"),
    dueDate: date(fd, "dueDate"),
    cadence: goalCadences.includes(cadence) ? cadence : "weekly",
  };
}

const formValues = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

export async function createGoalAction(_prev: GoalFormState, fd: FormData): Promise<GoalFormState> {
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const input = goalInput(fd);
    if (!UUID.test(input.ownerMemberId)) input.ownerMemberId = actor.memberId;
    const { id } = await createGoal(actor, input);
    refreshWorkspace(actor.workspaceSlug);
    href = str(fd, "next") === "onboarding" ? `/w/${actor.workspaceSlug}/onboarding?step=${str(fd, "nextStep") || "done"}` : `/w/${actor.workspaceSlug}/goals/${id}`;
  } catch (e) {
    return toActionError(e, formValues(fd));
  }
  redirect(href);
}

export async function editGoalAction(_prev: GoalFormState, fd: FormData): Promise<GoalFormState> {
  const id = str(fd, "goalId");
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const input = goalInput(fd);
    await editGoal(actor, id, input);
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/goals/${id}`;
  } catch (e) {
    return toActionError(e, formValues(fd));
  }
  redirect(href);
}

export async function postUpdateAction(_prev: GoalFormState, fd: FormData): Promise<GoalFormState> {
  const status = str(fd, "status") as GoalStatus;
  const confidence = num(fd, "confidence");
  const progress = num(fd, "progress");
  try {
    const actor = await actorFromForm(fd);
    await postUpdate(actor, str(fd, "goalId"), {
      body: str(fd, "body"),
      status: goalStatuses.includes(status) ? status : "on_track",
      progress: progress === null ? null : Math.max(0, Math.min(100, progress)),
      currentValue: num(fd, "currentValue"),
      confidence: confidence === null ? null : Math.round(confidence),
      aiDrafted: fd.get("aiDrafted") === "1",
    });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Update published" };
  } catch (e) {
    return toActionError(e, formValues(fd));
  }
}

/** Generic small goal operations, named by `op`. */
export async function goalOpAction(_prev: GoalFormState, fd: FormData): Promise<GoalFormState> {
  const goalId = str(fd, "goalId");
  const op = str(fd, "op");
  const target = str(fd, "target");
  try {
    const actor = await actorFromForm(fd);
    let message = "Saved";
    if (op === "archive" || op === "restore") {
      await setArchived(actor, goalId, op === "archive");
      message = op === "archive" ? "Goal archived" : "Goal restored";
    } else if (op === "follow" || op === "unfollow") {
      await setFollowing(actor, goalId, op === "follow");
      message = op === "follow" ? "Following. You'll get its updates." : "Unfollowed";
    } else if (op === "milestone.add") {
      await addMilestone(actor, goalId, str(fd, "title"), date(fd, "dueOn"));
      message = "Milestone added";
    } else if (op === "milestone.done" || op === "milestone.undone" || op === "milestone.delete") {
      if (!UUID.test(target)) return { error: "Unknown milestone." };
      await milestoneOp(actor, goalId, target, op.slice(10) as "done" | "undone" | "delete");
    } else if (op === "contributor.add") {
      if (!UUID.test(target)) return { error: "Choose a person." };
      await addContributor(actor, goalId, target);
      message = "Contributor added";
    } else if (op === "person.remove") {
      if (!UUID.test(target)) return { error: "Unknown person." };
      await removePerson(actor, goalId, target);
      message = "Removed";
    } else if (op === "stakeholders") {
      await setStakeholderTeams(actor, goalId, fd.getAll("teamIds").map(String).filter((t) => UUID.test(t)));
      message = "Stakeholder teams saved";
    } else if (op === "link" || op === "unlink") {
      if (!UUID.test(target)) return { error: "Choose a work item." };
      if (op === "link") await linkActivity(actor, goalId, target);
      else await unlinkActivity(actor, goalId, target);
      message = op === "link" ? "Work linked to the goal" : "Unlinked";
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}

/** Uploads an image pasted or dropped into an update. Returns its Markdown. */
export async function uploadGoalImageAction(fd: FormData): Promise<{ markdown?: string; error?: string }> {
  try {
    const actor = await actorFromForm(fd);
    const file = fd.get("file");
    if (!(file instanceof File)) return { error: "Choose an image file." };
    const r = await saveGoalImage(actor.workspaceId, file);
    if ("error" in r) return { error: r.error };
    const alt = (file.name || "image").replace(/\.[a-z0-9]+$/i, "").replace(/[[\]()]/g, "").slice(0, 60);
    return { markdown: `![${alt}](/api/goal-images/${r.key})` };
  } catch (e) {
    const r = toActionError(e);
    return { error: r.error ?? "Upload failed." };
  }
}
