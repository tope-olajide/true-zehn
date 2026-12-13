"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireOwner } from "@/server/auth/session";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { isApp, isProvider } from "./registry";
import { clearNotionVerificationToken, connectorSyncNow, connectUrl, connectWithToken, disconnectConnector, exportRecapToNotion, mapConnectorUser, removeConnectorApp, setConnectorTeam, setNotionExportParent, setupConnectorApp } from "./service";

export type ConnectorState = ActionResult & { url?: string; message?: string; values?: Record<string, string> };

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Owner: save, remove or reset an instance connector app (Admin → Integration apps). */
export async function connectorAppAction(_prev: ConnectorState, fd: FormData): Promise<ConnectorState> {
  const app = str(fd, "app");
  const values = { clientId: str(fd, "clientId") };
  try {
    if (!isApp(app)) return { error: "Unknown app." };
    const owner = await requireOwner();
    const op = str(fd, "op");
    if (op === "remove") await removeConnectorApp(owner.id, app);
    else if (op === "reset-notion-token") await clearNotionVerificationToken();
    else await setupConnectorApp(owner.id, app, { clientId: values.clientId, clientSecret: str(fd, "clientSecret"), webhookSecret: optional(fd, "webhookSecret") });
    revalidatePath("/admin");
    return { ok: true, message: op === "remove" ? "App removed" : op === "reset-notion-token" ? "Cleared. Notion's next verification request will be shown here." : "App saved. Workspace admins can connect it from Integrations." };
  } catch (e) {
    return toActionError(e, values);
  }
}

/** Workspace admin: connect, sync, map, team, disconnect, and the Notion export page. */
export async function connectorAction(_prev: ConnectorState, fd: FormData): Promise<ConnectorState> {
  const provider = str(fd, "provider");
  try {
    if (!isProvider(provider)) return { error: "Unknown integration." };
    const actor = await actorFromForm(fd);
    const op = str(fd, "op");
    let out: ConnectorState;
    if (op === "connect") return { ok: true, url: await connectUrl(actor, provider, await origin()) };
    else if (op === "token") out = { ok: true, message: `Connected to ${await connectWithToken(actor, provider, str(fd, "token"), await origin())}. History is importing in the background.` };
    else if (op === "sync") out = { ok: true, message: await connectorSyncNow(actor, provider, await origin()) };
    else if (op === "map") {
      const id = str(fd, "extUserId");
      if (!/^[A-Za-z0-9:_.-]{1,128}$/.test(id)) return { error: "That isn't a valid account." };
      const moved = await mapConnectorUser(actor, provider, id, optional(fd, "memberId"));
      out = { ok: true, message: `Mapped. ${moved} existing ${moved === 1 ? "item" : "items"} updated.` };
    } else if (op === "team") {
      await setConnectorTeam(actor, provider, optional(fd, "teamId"));
      out = { ok: true, message: "Team saved" };
    } else if (op === "disconnect") {
      await disconnectConnector(actor, provider);
      out = { ok: true, message: "Disconnected. Imported history stays." };
    } else if (op === "notion-parent" && provider === "notion") {
      await setNotionExportParent(actor, str(fd, "parentId"));
      out = { ok: true, message: "Recaps will be exported under that page." };
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return out;
  } catch (e) {
    return toActionError(e);
  }
}

export async function exportNotionAction(_prev: ConnectorState, fd: FormData): Promise<ConnectorState> {
  try {
    const actor = await actorFromForm(fd);
    const url = await exportRecapToNotion(actor, str(fd, "recapId"));
    return { ok: true, url, message: "Exported to Notion" };
  } catch (e) {
    return toActionError(e);
  }
}
