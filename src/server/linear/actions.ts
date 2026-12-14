"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireOwner } from "@/server/auth/session";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { disconnectLinear, linearInstallUrl, linearSyncNow, mapLinearUser, removeLinearApp, setLinearTeam, setupLinearApp } from "./service";

type R = ActionResult & { url?: string; message?: string; values?: Record<string, string> };

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function saveLinearAppAction(_prev: R, fd: FormData): Promise<R> {
  const values = { clientId: str(fd, "clientId") };
  try {
    const owner = await requireOwner();
    await setupLinearApp(owner.id, { clientId: values.clientId, clientSecret: str(fd, "clientSecret"), webhookSecret: str(fd, "webhookSecret") });
    revalidatePath("/admin");
    return { ok: true, message: "Linear app saved. Workspace admins can now connect Linear from Integrations." };
  } catch (e) {
    return toActionError(e, values);
  }
}

export async function removeLinearAppAction(): Promise<{ ok: boolean }> {
  const owner = await requireOwner();
  await removeLinearApp(owner.id);
  revalidatePath("/admin");
  return { ok: true };
}

export async function linearInstallAction(_prev: R, fd: FormData): Promise<R> {
  try {
    return { ok: true, url: await linearInstallUrl(await actorFromForm(fd), await origin()) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function linearSyncAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    const message = await linearSyncNow(actor);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function linearMapAction(_prev: R, fd: FormData): Promise<R> {
  const id = str(fd, "linearUserId");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "That isn't a Linear user." };
  try {
    const actor = await actorFromForm(fd);
    const moved = await mapLinearUser(actor, id, optional(fd, "memberId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: `Mapped. ${moved} existing ${moved === 1 ? "item" : "items"} updated.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function linearTeamAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    await setLinearTeam(actor, optional(fd, "teamId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Team saved" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function linearDisconnectAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    await disconnectLinear(actor);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Linear disconnected" };
  } catch (e) {
    return toActionError(e);
  }
}
