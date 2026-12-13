"use server";

import { requireUser } from "@/server/auth/session";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";
import { dismissDiscovery, generatePack, setOptin } from "./service";

export type KState = ActionResult & { message?: string };

export async function dismissDiscoveryAction(slug: string, key: string): Promise<{ ok: boolean }> {
  const me = await requireUser();
  const ws = await getMemberWorkspace(slug, me.id);
  if (!ws) return { ok: false };
  try {
    await dismissDiscovery(toActor(ws, me.id), key);
    refreshWorkspace(slug);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function optinAction(_prev: KState, fd: FormData): Promise<KState> {
  try {
    const actor = await actorFromForm(fd);
    const on = str(fd, "op") !== "off";
    await setOptin(actor, on, str(fd, "skills"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: on ? "You're on the expertise map" : "You've left the expertise map" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function generatePackAction(slug: string, teamId: string | null): Promise<{ ok: boolean; message: string }> {
  if (teamId && !/^[0-9a-f-]{36}$/.test(teamId)) return { ok: false, message: "Unknown team." };
  const me = await requireUser();
  const ws = await getMemberWorkspace(slug, me.id);
  if (!ws) return { ok: false, message: "You're not a member of this workspace." };
  try {
    const r = await generatePack(toActor(ws, me.id), { id: me.id, isOwner: me.instanceRole === "owner" }, teamId);
    refreshWorkspace(slug);
    return r;
  } catch (e) {
    return { ok: false, message: toActionError(e).error ?? "Couldn't build the pack." };
  }
}
