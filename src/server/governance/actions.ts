"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { RETENTION_KINDS } from "./rules";
import { deleteWorkspace, revokeAllKeys, saveRetention, signOutEverywhere } from "./service";

export type GovState = ActionResult & { message?: string };

export async function governanceAction(_prev: GovState, fd: FormData): Promise<GovState> {
  let to: string | null = null;
  try {
    const actor = await actorFromForm(fd);
    const op = str(fd, "op");
    let message: string;
    if (op === "retention") {
      await saveRetention(actor, Object.fromEntries(RETENTION_KINDS.map((k) => [k, str(fd, k)])));
      message = "Retention saved. It applies once a day.";
    } else if (op === "signout") {
      message = `Signed out of ${await signOutEverywhere(actor, str(fd, "memberId"))} session(s).`;
    } else if (op === "revoke-keys") {
      message = `${await revokeAllKeys(actor, str(fd, "memberId"))} key(s) revoked.`;
    } else if (op === "delete-workspace") {
      await deleteWorkspace(actor, str(fd, "confirm"));
      to = "/app";
      message = "Workspace deleted.";
    } else return { error: "Unknown action." };
    if (!to) refreshWorkspace(actor.workspaceSlug);
    if (!to) return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
  redirect(to!);
}

/** Deletes your own account (password required). Better Auth's beforeDelete blocks owners of shared workspaces. */
export async function deleteAccountAction(_prev: GovState, fd: FormData): Promise<GovState> {
  const password = String(fd.get("password") ?? "");
  if (!password) return { fieldErrors: { password: "Enter your password." } };
  try {
    await getAuth().api.deleteUser({ body: { password }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { error: e.statusCode === 400 || e.statusCode === 401 ? "That password isn't right." : e.message };
    return { error: "Your account couldn't be deleted. Try again." };
  }
  redirect("/?deleted=1");
}
