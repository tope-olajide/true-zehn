"use server";

import { redirect } from "next/navigation";
import { sourceTypes, type SourceType } from "@/server/db/schema/ask";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { LEAD_OPTIONS } from "./rules";
import { answerNow, createQuestion, deleteQuestion, setSubscribed, updateQuestion, type QuestionInput } from "./service";

export type QState = ActionResult & { message?: string };
const UUID = /^[0-9a-f-]{36}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function input(fd: FormData): QuestionInput {
  const kind = str(fd, "kind") === "before_1on1" ? "before_1on1" : "schedule";
  const vis = str(fd, "visibility");
  const team = optional(fd, "teamId");
  const project = optional(fd, "projectId");
  const types = str(fd, "types")
    .split(",")
    .filter((t): t is SourceType => (sourceTypes as readonly string[]).includes(t));
  const time = HHMM.test(str(fd, "time")) ? str(fd, "time") : "09:00";
  const lead = Number(str(fd, "leadMinutes"));
  const meetingTime = HHMM.test(str(fd, "meetingTime")) ? str(fd, "meetingTime") : "10:00";
  return {
    question: str(fd, "question"),
    presetId: optional(fd, "presetId"),
    scope: { teamId: team && UUID.test(team) ? team : null, projectId: project && UUID.test(project) ? project : null, types },
    visibility: vis === "team" || vis === "workspace" ? vis : "private",
    kind,
    time,
    days: fd
      .getAll("days")
      .map(Number)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    timeZone: str(fd, "timeZone") || "UTC",
    oneOnOne: kind === "before_1on1" ? { weekday: Math.min(6, Math.max(0, Number(str(fd, "meetingDay")) || 1)), time: meetingTime, leadMinutes: (LEAD_OPTIONS as readonly number[]).includes(lead) ? lead : 60 } : null,
    inBrief: fd.get("inBrief") === "on",
    enabled: fd.get("enabled") !== "off",
  };
}

const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

export async function saveQuestionAction(_prev: QState, fd: FormData): Promise<QState> {
  const id = str(fd, "questionId");
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const target = UUID.test(id) ? id : (await createQuestion(actor, input(fd))).id;
    if (UUID.test(id)) await updateQuestion(actor, id, input(fd));
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/questions/${target}`;
  } catch (e) {
    return toActionError(e, values(fd));
  }
  redirect(href);
}

export async function questionOpAction(_prev: QState, fd: FormData): Promise<QState> {
  const id = str(fd, "questionId");
  const op = str(fd, "op");
  try {
    const actor = await actorFromForm(fd);
    if (op === "subscribe" || op === "unsubscribe") await setSubscribed(actor, id, op === "subscribe");
    else if (op === "answer-now") await answerNow(actor, id);
    else if (op === "delete") {
      await deleteQuestion(actor, id);
      refreshWorkspace(actor.workspaceSlug);
      redirect(`/w/${actor.workspaceSlug}/questions`);
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: op === "subscribe" ? "Subscribed. You'll get answers on its schedule." : op === "unsubscribe" ? "Unsubscribed" : "Answered" };
  } catch (e) {
    return toActionError(e);
  }
}
