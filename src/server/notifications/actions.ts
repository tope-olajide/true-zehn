"use server";

import { redirect } from "next/navigation";
import { HHMM } from "@/lib/time";
import type { NotificationPrefs } from "@/server/db/schema";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { actorFor } from "@/server/workspaces/context";
import { CATEGORIES, CHANNELS, type Category } from "./types";
import { getSettings, listNotifications, markRead, openNotification, saveSettings, unreadCount } from "./service";

const UUID = /^[0-9a-f-]{36}$/;

/** Bell popover: latest 8 and the unread count, loaded when it opens (and polled lightly). */
export async function bellAction(slug: string) {
  const actor = await actorFor(slug);
  if (!actor) return { unread: 0, items: [] };
  const [unread, list] = await Promise.all([unreadCount(actor), listNotifications(actor, { category: null, unread: false, before: null }, 8)]);
  return { unread, items: list.items.map((n) => ({ id: n.id, title: n.title, body: n.body, category: n.category, createdAt: n.createdAt.toISOString(), read: Boolean(n.readAt) })) };
}

export async function unreadAction(slug: string): Promise<number> {
  const actor = await actorFor(slug);
  return actor ? unreadCount(actor) : 0;
}

export async function markReadAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    const id = str(fd, "id");
    const read = str(fd, "read") !== "false";
    await markRead(actor, id === "all" ? "all" : UUID.test(id) ? [id] : [], read);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/** Opens a notification: marks it read and follows its deep link. */
export async function openAction(slug: string, id: string): Promise<void> {
  const actor = await actorFor(slug);
  if (!actor || !UUID.test(id)) redirect(`/w/${slug}/notifications`);
  const href = await openNotification(actor, id);
  redirect(href ?? `/w/${slug}/notifications`);
}

export async function savePrefsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    const current = (await getSettings(actor)).prefs;
    const categories: NotificationPrefs["categories"] = {};
    for (const c of Object.keys(CATEGORIES) as Category[]) {
      const channels = Object.fromEntries(CHANNELS.map((ch) => [ch, fd.get(`${c}:${ch}`) === "on"])) as NotificationPrefs["categories"][string]["channels"];
      categories[c] = { channels, mode: str(fd, `${c}:mode`) === "digest" ? "digest" : "immediate" };
    }
    const start = str(fd, "quietStart");
    const end = str(fd, "quietEnd");
    if (!HHMM.test(start) || !HHMM.test(end)) return { fieldErrors: { quiet: "Use times like 18:00." } };
    const mutedTeams = fd.getAll("mutedTeams").map(String).filter((t) => UUID.test(t));
    await saveSettings(actor, { prefs: { ...current, categories, quietHours: { enabled: fd.get("quietEnabled") === "on", start, end }, workingDaysOnly: fd.get("workingDaysOnly") === "on", mutedTeams } });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/** Focus mode and snooze: hold interruptions for a while (in-app notifications still arrive). */
export async function holdAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    const what = str(fd, "what");
    const hours = Number(str(fd, "hours"));
    const until = [1, 2, 4, 24].includes(hours) ? new Date(Date.now() + hours * 3_600_000) : null;
    if (what === "focus") await saveSettings(actor, { focusUntil: until });
    else if (what === "snooze") await saveSettings(actor, { snoozedUntil: until });
    else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
