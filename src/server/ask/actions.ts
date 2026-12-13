"use server";

import { toActionError } from "@/server/errors";
import { actorFor } from "@/server/workspaces/context";
import { refreshWorkspace } from "@/server/workspaces/action-helpers";
import { deleteConversation, setSaved } from "./service";

const UUID = /^[0-9a-f-]{36}$/;

export async function setSavedAction(slug: string, messageId: string, saved: boolean): Promise<{ ok: boolean; message: string }> {
  if (!UUID.test(messageId)) return { ok: false, message: "Unknown answer." };
  const actor = await actorFor(slug);
  if (!actor) return { ok: false, message: "You're not a member of this workspace." };
  try {
    await setSaved(actor, messageId, saved);
    refreshWorkspace(slug);
    return { ok: true, message: saved ? "Saved to your answers" : "Removed from saved answers" };
  } catch (e) {
    return { ok: false, message: toActionError(e).error ?? "Couldn't save." };
  }
}

export async function deleteConversationAction(slug: string, id: string): Promise<{ ok: boolean }> {
  if (!UUID.test(id)) return { ok: false };
  const actor = await actorFor(slug);
  if (!actor) return { ok: false };
  await deleteConversation(actor, id);
  refreshWorkspace(slug);
  return { ok: true };
}
