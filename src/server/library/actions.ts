"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { learningStatuses, learningTypes, type LearningStatus, type LearningType } from "@/server/db/schema/library";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";
import { parseTopics } from "./rules";
import {
  addHighlight,
  captureLearning,
  deleteHighlight,
  deleteItem,
  deleteReflection,
  editSummary,
  linkToGoal,
  saveReadingGoal,
  saveReflection,
  setStatus,
  summarizeLearningItem,
  unlinkFromGoal,
  updateItem,
} from "./service";

export type LibState = ActionResult & { message?: string };
const UUID = /^[0-9a-f-]{36}$/;

const vis = (fd: FormData) => {
  const v = str(fd, "visibility");
  return v === "team" || v === "workspace" ? v : "private";
};
const uuidOrNull = (fd: FormData, n: string) => {
  const v = optional(fd, n);
  return v && UUID.test(v) ? v : null;
};
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

export async function captureLearningAction(_prev: LibState, fd: FormData): Promise<LibState> {
  const type = str(fd, "type") as LearningType;
  const status = str(fd, "status") as LearningStatus;
  const rawUrl = optional(fd, "url");
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const file = fd.get("pdf");
    const r = await captureLearning(actor, {
      url: rawUrl ? (/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`) : null,
      title: optional(fd, "title")?.slice(0, 200) ?? null,
      author: optional(fd, "author")?.slice(0, 120) ?? null,
      type: learningTypes.includes(type) ? type : null,
      topics: parseTopics(str(fd, "topics")),
      notes: optional(fd, "notes")?.slice(0, 20_000) ?? null,
      visibility: vis(fd),
      teamId: uuidOrNull(fd, "teamId"),
      projectId: uuidOrNull(fd, "projectId"),
      status: learningStatuses.includes(status) ? status : "inbox",
      pdf: file instanceof File && file.size ? file : null,
    });
    refreshWorkspace(actor.workspaceSlug);
    const next = str(fd, "next");
    href = next === "onboarding" ? `/w/${actor.workspaceSlug}/onboarding?step=${str(fd, "nextStep") || "done"}` : `/w/${actor.workspaceSlug}/library/${r.id}${r.warning ? `?warning=${encodeURIComponent(r.warning)}` : ""}`;
  } catch (e) {
    return toActionError(e, values(fd));
  }
  redirect(href);
}

export async function updateItemAction(_prev: LibState, fd: FormData): Promise<LibState> {
  const type = str(fd, "type") as LearningType;
  try {
    const actor = await actorFromForm(fd);
    await updateItem(actor, str(fd, "itemId"), {
      title: str(fd, "title"),
      author: optional(fd, "author")?.slice(0, 120) ?? null,
      type: learningTypes.includes(type) ? type : "article",
      topics: parseTopics(str(fd, "topics")),
      visibility: vis(fd),
      teamId: uuidOrNull(fd, "teamId"),
      projectId: uuidOrNull(fd, "projectId"),
      notes: optional(fd, "notes")?.slice(0, 20_000) ?? null,
    });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Saved" };
  } catch (e) {
    return toActionError(e, values(fd));
  }
}

/** Small item operations, named by `op`. */
export async function libraryOpAction(_prev: LibState, fd: FormData): Promise<LibState> {
  const id = str(fd, "itemId");
  const op = str(fd, "op");
  const target = str(fd, "target");
  try {
    const actor = await actorFromForm(fd);
    let message = "Saved";
    if (op === "status") {
      const s = str(fd, "status") as LearningStatus;
      if (!learningStatuses.includes(s)) return { error: "Unknown status." };
      await setStatus(actor, id, s);
      message = s === "completed" ? "Marked completed" : s === "reading" ? "Moved to Reading" : "Moved to Inbox";
    } else if (op === "highlight") {
      await addHighlight(actor, id, str(fd, "quote"), optional(fd, "note"));
      message = "Highlight saved";
    } else if (op === "highlight.delete") {
      if (!UUID.test(target)) return { error: "Unknown highlight." };
      await deleteHighlight(actor, target);
      message = "Highlight removed";
    } else if (op === "reflection") {
      await saveReflection(actor, id, str(fd, "body"), fd.get("shared") === "on", uuidOrNull(fd, "target"));
      message = "Reflection saved";
    } else if (op === "reflection.delete") {
      if (!UUID.test(target)) return { error: "Unknown reflection." };
      await deleteReflection(actor, target);
      message = "Reflection removed";
    } else if (op === "summary") {
      await editSummary(actor, id, str(fd, "summary"), str(fd, "keyIdeas").split("\n"));
      message = "Summary saved";
    } else if (op === "goal.link" || op === "goal.unlink") {
      if (!UUID.test(target)) return { error: "Choose a goal." };
      if (op === "goal.link") await linkToGoal(actor, id, target);
      else await unlinkFromGoal(actor, id, target);
      message = op === "goal.link" ? "Linked to the goal" : "Unlinked";
    } else if (op === "delete") {
      await deleteItem(actor, id);
      refreshWorkspace(actor.workspaceSlug);
      redirect(`/w/${actor.workspaceSlug}/library`);
    } else if (op === "reading-goal") {
      const off = fd.get("off") === "1";
      await saveReadingGoal(actor, off ? null : { period: str(fd, "period") === "month" ? "month" : "week", target: Number(str(fd, "target")), streaks: fd.get("streaks") === "on" });
      message = off ? "Reading goal turned off" : "Reading goal saved";
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message };
  } catch (e) {
    return toActionError(e, values(fd));
  }
}

export async function summarizeAction(slug: string, itemId: string): Promise<{ ok: boolean; message: string }> {
  if (!UUID.test(itemId)) return { ok: false, message: "Unknown item." };
  const me = await requireUser();
  const ws = await getMemberWorkspace(slug, me.id);
  if (!ws) return { ok: false, message: "You're not a member of this workspace." };
  try {
    const r = await summarizeLearningItem(toActor(ws, me.id), { id: me.id, isOwner: me.instanceRole === "owner" }, itemId);
    refreshWorkspace(slug);
    return r;
  } catch (e) {
    return { ok: false, message: toActionError(e).error ?? "Couldn't summarise." };
  }
}
