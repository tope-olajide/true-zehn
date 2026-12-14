"use server";

import { workspaceRoles, type WorkspaceRole } from "@/server/db/schema/workspace";
import { toActionError, zodFieldErrors, type ActionResult } from "@/server/errors";
import { deleteAvatar, saveAvatar } from "@/server/profiles/avatar-store";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { profileSchema, profileValues } from "./schema";
import { changeMemberRole, removeMember, setMemberStatus, setMyAvatarKey, updateMyProfile } from "./service";

/** Settings → Members: change role, disable, enable, or remove one person. */
export async function manageMemberAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const op = str(formData, "op");
  const memberId = str(formData, "memberId");
  try {
    const actor = await actorFromForm(formData);
    if (op === "role") {
      const role = str(formData, "role") as WorkspaceRole;
      if (!workspaceRoles.includes(role)) return { error: "Choose a role." };
      await changeMemberRole(actor, memberId, role);
    } else if (op === "disable" || op === "enable") {
      await setMemberStatus(actor, memberId, op === "disable" ? "disabled" : "active");
    } else if (op === "remove") {
      await removeMember(actor, memberId);
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveProfileAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const values = profileValues(formData);
  const shown = { ...values, days: values.days.join(",") };
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values: shown };
  try {
    const actor = await actorFromForm(formData);
    await updateMyProfile(actor, parsed.data);
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, values: shown };
  } catch (e) {
    return toActionError(e, shown);
  }
}

/** Uploads (or removes) the actor's avatar. Files are type-sniffed and capped at 1 MB. */
export async function avatarAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(formData);
    if (str(formData, "op") === "remove") {
      const prev = await setMyAvatarKey(actor, null);
      await deleteAvatar(prev);
    } else {
      const file = formData.get("avatar");
      if (!(file instanceof File) || file.size === 0) return { fieldErrors: { avatar: "Choose an image file." } };
      const saved = await saveAvatar(file);
      if ("error" in saved) return { fieldErrors: { avatar: saved.error } };
      const prev = await setMyAvatarKey(actor, saved.key);
      await deleteAvatar(prev);
    }
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
