"use server";

import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { addComment, deleteComment, editComment, toggleReaction } from "./service";

export type DiscussState = ActionResult & { message?: string; skipped?: string[] };
const UUID = /^[0-9a-f-]{36}$/;

export async function commentAction(_prev: DiscussState, fd: FormData): Promise<DiscussState> {
  try {
    const actor = await actorFromForm(fd);
    const op = str(fd, "op");
    let out: DiscussState;
    if (op === "edit") {
      await editComment(actor, str(fd, "commentId"), str(fd, "body"));
      out = { ok: true, message: "Comment updated" };
    } else if (op === "delete") {
      await deleteComment(actor, str(fd, "commentId"));
      out = { ok: true, message: "Comment deleted" };
    } else {
      const parentId = UUID.test(str(fd, "parentId")) ? str(fd, "parentId") : null;
      const r = await addComment(actor, { type: str(fd, "targetType"), id: str(fd, "targetId"), parentId, body: str(fd, "body") });
      const told = r.notified.length ? ` ${r.notified.join(", ")} ${r.notified.length === 1 ? "was" : "were"} notified.` : "";
      out = { ok: true, message: `${parentId ? "Reply" : "Comment"} posted.${told}`, skipped: r.skipped };
    }
    refreshWorkspace(actor.workspaceSlug);
    return out;
  } catch (e) {
    return toActionError(e);
  }
}

export async function reactionAction(_prev: DiscussState, fd: FormData): Promise<DiscussState> {
  try {
    const actor = await actorFromForm(fd);
    await toggleReaction(actor, str(fd, "targetType"), str(fd, "targetId"), str(fd, "emoji"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
