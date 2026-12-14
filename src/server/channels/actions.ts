"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireOwner, requireUser } from "@/server/auth/session";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { slackManifest } from "./config";
import {
  connectTeamsChannel,
  disconnectChannel,
  emailInvite,
  linkMySlack,
  linkMyTeams,
  requestPasswordEmail,
  retryProblem,
  sendEmailCode,
  setChannelEvents,
  setupEmail,
  setupSlackApp,
  slackInstallUrl,
  teardownEmail,
  teardownSlackApp,
  testEmail,
  testMine,
  testWorkspaceChannel,
  unlinkMine,
  verifyEmailCode,
} from "./service";

export type R = ActionResult & { message?: string; url?: string };

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const provider = (fd: FormData): "slack" | "teams" => (str(fd, "provider") === "teams" ? "teams" : "slack");

// Instance owner ------------------------------------------------------------------------------

export async function saveEmailAction(_prev: R, fd: FormData): Promise<R> {
  const values = { from: str(fd, "from") };
  try {
    const owner = await requireOwner();
    await setupEmail(owner.id, { apiKey: str(fd, "apiKey"), from: values.from });
    revalidatePath("/admin");
    return { ok: true, message: "Email settings saved. Send a test to check them." };
  } catch (e) {
    return toActionError(e, values);
  }
}

export async function testEmailAction(_prev: R, fd: FormData): Promise<R> {
  await requireOwner();
  const r = await testEmail(str(fd, "to"));
  return r.ok ? { ok: true, message: r.message } : { error: r.message };
}

export async function removeEmailAction(): Promise<{ ok: boolean }> {
  const owner = await requireOwner();
  await teardownEmail(owner.id);
  revalidatePath("/admin");
  return { ok: true };
}

/** The "Create app from manifest" link for Slack, pointing back at this site. */
export async function slackManifestUrlAction(): Promise<string> {
  await requireOwner();
  return `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(slackManifest(await origin())))}`;
}

export async function saveSlackAppAction(_prev: R, fd: FormData): Promise<R> {
  const values = { clientId: str(fd, "clientId"), appId: str(fd, "appId") };
  try {
    const owner = await requireOwner();
    await setupSlackApp(owner.id, { clientId: values.clientId, clientSecret: str(fd, "clientSecret"), appId: values.appId || null, signingSecret: str(fd, "signingSecret") });
    revalidatePath("/admin");
    return { ok: true, message: "Slack app saved. Workspace admins can now add it to Slack from Integrations." };
  } catch (e) {
    return toActionError(e, values);
  }
}

export async function removeSlackAppAction(): Promise<{ ok: boolean }> {
  const owner = await requireOwner();
  await teardownSlackApp(owner.id);
  revalidatePath("/admin");
  return { ok: true };
}

// Workspace admins ----------------------------------------------------------------------------

export async function slackInstallAction(_prev: R, fd: FormData): Promise<R> {
  try {
    return { ok: true, url: await slackInstallUrl(await actorFromForm(fd), await origin()) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function connectTeamsChannelAction(_prev: R, fd: FormData): Promise<R> {
  const values = { channel: str(fd, "channel") };
  try {
    const actor = await actorFromForm(fd);
    await connectTeamsChannel(actor, { url: str(fd, "url"), channel: values.channel });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Teams channel connected. A test message was posted." };
  } catch (e) {
    return toActionError(e, values);
  }
}

export async function channelEventsAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    await setChannelEvents(actor, provider(fd), { decisions: fd.get("decisions") === "on", shipped: fd.get("shipped") === "on" });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Saved" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function disconnectChannelAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    await disconnectChannel(actor, provider(fd));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Disconnected" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function testChannelAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const r = await testWorkspaceChannel(await actorFromForm(fd), provider(fd));
    return r.ok ? { ok: true, message: r.message } : { error: r.message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function retryProblemAction(_prev: R, fd: FormData): Promise<R> {
  const id = str(fd, "id");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Unknown delivery." };
  try {
    const actor = await actorFromForm(fd);
    const status = await retryProblem(actor, str(fd, "kind") === "post" ? "post" : "delivery", id);
    refreshWorkspace(actor.workspaceSlug);
    return status === "sent" ? { ok: true, message: "Delivered" } : { error: status === "queued" ? "Still failing; it will retry automatically." : "Still not delivered. See the reason in the list." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function emailInviteAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    const link = str(fd, "link");
    // Only links to this site's join page can be emailed.
    if (!link.startsWith(`${await origin()}/join/`)) return { error: "Create an invite link first." };
    const r = await emailInvite(actor, str(fd, "to"), link, str(fd, "workspaceName").slice(0, 80) || "a TrueZehn workspace");
    return r.ok ? { ok: true, message: r.message } : { error: r.message };
  } catch (e) {
    return toActionError(e);
  }
}

// Everyone ------------------------------------------------------------------------------------

export async function linkTeamsAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    await linkMyTeams(actor, str(fd, "url"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Teams connected. A test message was sent to your chat." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function linkSlackAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    const name = await linkMySlack(actor, str(fd, "slackId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: `Slack connected as ${name}.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function unlinkAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const actor = await actorFromForm(fd);
    await unlinkMine(actor, provider(fd));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message: "Disconnected" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function testMineAction(_prev: R, fd: FormData): Promise<R> {
  const ch = str(fd, "channel");
  if (ch !== "email" && ch !== "slack" && ch !== "teams") return { error: "Unknown channel." };
  try {
    const r = await testMine(await actorFromForm(fd), ch);
    return r.ok ? { ok: true, message: r.message } : { error: r.message };
  } catch (e) {
    return toActionError(e);
  }
}

export async function sendEmailCodeAction(_prev: R): Promise<R> {
  try {
    const me = await requireUser();
    const to = await sendEmailCode(me.id);
    revalidatePath("/account");
    return { ok: true, message: `Code sent to ${to}.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function verifyEmailCodeAction(_prev: R, fd: FormData): Promise<R> {
  try {
    const me = await requireUser();
    await verifyEmailCode(me.id, str(fd, "code"));
    revalidatePath("/account");
    return { ok: true, message: "Email verified" };
  } catch (e) {
    return toActionError(e);
  }
}

/** Public (/forgot). Same answer whether or not the account exists. */
export async function forgotPasswordAction(_prev: R, fd: FormData): Promise<R> {
  const username = str(fd, "username").slice(0, 40);
  if (!username) return { fieldErrors: { username: "Enter your username." } };
  try {
    await requestPasswordEmail(username);
  } catch (e) {
    console.error("reset email failed", e instanceof Error ? e.message : e);
  }
  return { ok: true, message: "If that account has a verified email, a reset link is on its way. It works once, for 60 minutes." };
}
