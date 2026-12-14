"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/server/auth/session";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { disconnect, installUrl, manifestForm, mapLogin, removeGithubApp, setConnectionTeam, syncNow } from "./service";

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Owner: builds the manifest form for GitHub (submitted by the browser to github.com). */
export async function manifestFormAction(): Promise<{ action: string; manifest: string }> {
  const owner = await requireOwner();
  return manifestForm(owner.id, await origin());
}

export async function removeAppAction(_prev: ActionResult): Promise<ActionResult> {
  const owner = await requireOwner();
  await removeGithubApp(owner.id);
  revalidatePath("/admin");
  return { ok: true };
}

export async function installAction(_prev: ActionResult & { url?: string }, fd: FormData): Promise<ActionResult & { url?: string }> {
  try {
    return { ok: true, url: await installUrl(await actorFromForm(fd)) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function syncAction(_prev: ActionResult & { message?: string }, fd: FormData): Promise<ActionResult & { message?: string }> {
  try {
    const actor = await actorFromForm(fd);
    const message = await syncNow(actor);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function mapAction(_prev: ActionResult & { message?: string }, fd: FormData): Promise<ActionResult & { message?: string }> {
  const login = str(fd, "login");
  if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) return { error: "That isn't a GitHub username." };
  try {
    const actor = await actorFromForm(fd);
    const moved = await mapLogin(actor, login, optional(fd, "memberId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: `Mapped @${login}. ${moved} existing ${moved === 1 ? "item" : "items"} updated.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function teamAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    await setConnectionTeam(actor, optional(fd, "teamId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function disconnectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(fd);
    await disconnect(actor);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
