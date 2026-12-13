"use server";

import { redirect } from "next/navigation";
import { HHMM, isValidTimeZone } from "@/lib/time";
import { requireUser } from "@/server/auth/session";
import { assertCan } from "@/server/authz/policy";
import { toActionError, type ActionResult } from "@/server/errors";
import { getMemberWorkspace } from "@/server/workspaces/service";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { routineDefaults, saveRoutineDefaults, saveSchedule, testBrief } from "./engine";

const days = (fd: FormData, name: string) => [...new Set(fd.getAll(name).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];

/** Settings → Morning routine (and the onboarding step): brief time, days, zone, reminders. */
export async function saveRoutineAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const briefTime = str(fd, "briefTime");
  const checkinTime = str(fd, "checkinTime");
  const tz = str(fd, "timeZone");
  if (!HHMM.test(briefTime)) return { fieldErrors: { briefTime: "Use a time like 08:30." } };
  if (!HHMM.test(checkinTime)) return { fieldErrors: { checkinTime: "Use a time like 10:00." } };
  if (!isValidTimeZone(tz)) return { fieldErrors: { timeZone: "Choose a valid time zone." } };
  const briefDays = days(fd, "briefDays");
  const briefOn = fd.get("briefEnabled") === "on";
  if (briefOn && !briefDays.length) return { fieldErrors: { briefDays: "Choose at least one day, or turn the scheduled brief off." } };
  let href: string | null = null;
  try {
    const actor = await actorFromForm(fd);
    await saveSchedule(actor, "brief", { time: briefTime, days: briefDays, enabled: briefOn, timeZone: tz });
    await saveSchedule(actor, "checkin_reminder", { time: checkinTime, days: days(fd, "checkinDays"), enabled: fd.get("checkinEnabled") === "on", timeZone: tz });
    const planning = await routineDefaults(actor.workspaceId);
    const ws = await getMemberWorkspace(actor.workspaceSlug, actor.userId);
    await saveSchedule(actor, "weekly_planning", { time: planning.planningTime, days: [ws?.weekStart ?? 1], enabled: fd.get("planningEnabled") === "on", timeZone: tz });
    await saveSchedule(actor, "weekly_recap", { time: "16:00", days: [((ws?.weekStart ?? 1) + 4) % 7], enabled: fd.get("recapEnabled") === "on", timeZone: tz });
    refreshWorkspace(actor.workspaceSlug);
    if (str(fd, "next")) href = str(fd, "next").startsWith(`/w/${actor.workspaceSlug}/`) ? str(fd, "next") : null;
  } catch (e) {
    return toActionError(e);
  }
  if (href) redirect(href);
  return { ok: true };
}

export async function testBriefAction(_prev: ActionResult & { message?: string }, fd: FormData): Promise<ActionResult & { message?: string }> {
  try {
    const me = await requireUser();
    const actor = await actorFromForm(fd);
    const ws = await getMemberWorkspace(actor.workspaceSlug, actor.userId);
    const r = await testBrief(actor, { id: me.id, name: me.name, isOwner: me.instanceRole === "owner" }, { timezone: ws?.timezone ?? "UTC", dateFormat: ws?.dateFormat ?? "medium" });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: r.status === "generated" ? "Test brief written and sent to your notifications." : (r.message ?? "Test brief sent to your notifications.") };
  } catch (e) {
    return toActionError(e);
  }
}

/** Settings → Workspace: defaults for people who haven't chosen their own routine. */
export async function saveDefaultsAction(_prev: ActionResult & { message?: string }, fd: FormData): Promise<ActionResult & { message?: string }> {
  const briefTime = str(fd, "briefTime");
  const planningTime = str(fd, "planningTime");
  if (!HHMM.test(briefTime) || !HHMM.test(planningTime)) return { error: "Use times like 08:30." };
  const briefDays = days(fd, "briefDays");
  if (!briefDays.length) return { error: "Choose at least one day." };
  try {
    const actor = await actorFromForm(fd);
    assertCan(actor.role, "workspace.update");
    const n = await saveRoutineDefaults(actor, { briefTime, briefDays, planningTime });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: `Defaults saved. ${n} ${n === 1 ? "person" : "people"} on the default routine updated; personal choices were left alone.` };
  } catch (e) {
    return toActionError(e);
  }
}
