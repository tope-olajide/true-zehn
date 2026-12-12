"use server";

import { z } from "zod";
import { HHMM } from "@/lib/time";
import { requireUser } from "@/server/auth/session";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { actorFor } from "@/server/workspaces/context";
import { draftFromWork, generateHighlights } from "./ai-service";
import { syncTeamReminders } from "@/server/schedules/engine";
import type { FollowUp } from "./rules";
import { actorToday, addHoliday, addLeave, addQuestion, archiveQuestion, removeHoliday, removeLeave, saveCheckin, setDayStatus, setSchedule } from "./service";

const MAX = { progress: 4000, plan: 2000, learning: 2000, reflection: 2000, blocker: 500, answer: 1000 };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/;

function textField(fd: FormData, name: keyof typeof MAX | string, max: number): string | null {
  const v = str(fd, name);
  if (v.length > max) throw new RangeError(name);
  return v || null;
}

export async function saveCheckinAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    const { today } = await actorToday(actor);
    const date = str(fd, "date");
    if (date !== today) return { error: "This form is from another day. Reload to check in for today." };
    let fields;
    try {
      const blockers = [0, 1, 2, 3, 4]
        .map((i) => ({ text: textField(fd, `blocker_${i}`, MAX.blocker) ?? "", waitingOnMemberId: optional(fd, `blocker_who_${i}`) }))
        .filter((b) => b.text)
        .map((b) => ({ ...b, waitingOnMemberId: b.waitingOnMemberId && UUID.test(b.waitingOnMemberId) ? b.waitingOnMemberId : null }));
      const followUps: FollowUp[] = [];
      const answers: { questionId: string; answer: string }[] = [];
      for (const [k, v] of fd.entries()) {
        if (k.startsWith("followup_") && UUID.test(k.slice(9)) && (v === "done" || v === "carried" || v === "dropped")) followUps.push({ id: k.slice(9), state: v });
        if (k.startsWith("answer_") && UUID.test(k.slice(7)) && String(v).trim()) answers.push({ questionId: k.slice(7), answer: String(v).slice(0, MAX.answer) });
      }
      const energyRaw = str(fd, "energy");
      fields = {
        date,
        teamId: optional(fd, "teamId"),
        progress: textField(fd, "progress", MAX.progress),
        plan: textField(fd, "plan", MAX.plan),
        blockers,
        learning: textField(fd, "learning", MAX.learning),
        reflection: textField(fd, "reflection", MAX.reflection),
        energy: /^[1-5]$/.test(energyRaw) ? Number(energyRaw) : null,
        visibility: str(fd, "visibility") === "workspace" ? ("workspace" as const) : ("team" as const),
        followUps,
        answers,
        attachedIds: fd.getAll("attach").map(String).filter((x) => UUID.test(x)),
      };
    } catch (e) {
      if (e instanceof RangeError) return { fieldErrors: { [e.message]: "That's too long. Please shorten it." } };
      throw e;
    }
    if (fields.teamId && !UUID.test(fields.teamId)) return { fieldErrors: { teamId: "Choose a team." } };
    if (!fields.progress && !fields.plan && !fields.blockers.length) return { error: "Add progress, a plan, or a blocker before you check in." };
    await saveCheckin(actor, fields, today);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function dayStatusAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const op = str(fd, "op");
  if (op !== "not_working" && op !== "snooze" && op !== "clear") return { error: "Unknown action." };
  try {
    const actor = await actorFromForm(fd);
    const { today } = await actorToday(actor);
    await setDayStatus(actor, today, op);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function draftAction(slug: string): Promise<{ progress: string; plan: string; source: "ai" | "rules"; message?: string } | { error: string }> {
  const me = await requireUser();
  const actor = await actorFor(slug);
  if (!actor) return { error: "You're not a member of this workspace." };
  return draftFromWork(actor, { id: me.id, isOwner: me.instanceRole === "owner" });
}

export async function highlightsAction(slug: string, teamId: string, date: string): Promise<{ ok: boolean; message: string }> {
  if (!UUID.test(teamId) || !DATE.test(date)) return { ok: false, message: "Unknown team or date." };
  const me = await requireUser();
  const actor = await actorFor(slug);
  if (!actor) return { ok: false, message: "You're not a member of this workspace." };
  const { tz } = await actorToday(actor);
  const r = await generateHighlights(actor, { id: me.id, isOwner: me.instanceRole === "owner" }, teamId, date, tz);
  refreshWorkspace(slug);
  return r;
}

export async function questionAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    if (str(fd, "op") === "archive") await archiveQuestion(actor, str(fd, "questionId"));
    else {
      const text = str(fd, "text");
      if (text.length < 5) return { fieldErrors: { text: "Write the question in at least 5 characters." } };
      if (text.length > 160) return { fieldErrors: { text: "Use at most 160 characters." } };
      await addQuestion(actor, str(fd, "teamId"), text);
    }
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

const scheduleSchema = z.object({ days: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Choose at least one day."), dueTime: z.string().regex(HHMM, "Use a time like 10:00.") });

export async function scheduleAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = scheduleSchema.safeParse({ days: fd.getAll("days").map(String), dueTime: str(fd, "dueTime") });
  if (!parsed.success) return { fieldErrors: { [String(parsed.error.issues[0].path[0])]: parsed.error.issues[0].message } };
  try {
    const actor = await actorFromForm(fd);
    await setSchedule(actor, str(fd, "teamId"), [...new Set(parsed.data.days)].sort(), parsed.data.dueTime);
    await syncTeamReminders(str(fd, "teamId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function holidayAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    if (str(fd, "op") === "remove") await removeHoliday(actor, str(fd, "id"));
    else {
      const date = str(fd, "date");
      const name = str(fd, "name");
      if (!DATE.test(date)) return { fieldErrors: { date: "Choose a date." } };
      if (name.length < 2 || name.length > 60) return { fieldErrors: { name: "Name it in 2 to 60 characters." } };
      await addHoliday(actor, date, name);
    }
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function leaveAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    if (str(fd, "op") === "remove") await removeLeave(actor, str(fd, "id"));
    else {
      const startsOn = str(fd, "startsOn");
      const endsOn = str(fd, "endsOn");
      if (!DATE.test(startsOn)) return { fieldErrors: { startsOn: "Choose a start date." } };
      if (!DATE.test(endsOn)) return { fieldErrors: { endsOn: "Choose an end date." } };
      await addLeave(actor, startsOn, endsOn, optional(fd, "note")?.slice(0, 120) ?? null);
    }
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
