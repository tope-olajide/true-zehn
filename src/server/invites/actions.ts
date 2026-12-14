"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { workspaceRoles, type WorkspaceRole } from "@/server/db/schema/workspace";
import { toActionError, type ActionResult } from "@/server/errors";
import { BUILD_SITE_URL } from "@/server/platform/build-context.generated";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { headers } from "next/headers";
import { acceptInvite, createInvite, revokeInvite } from "./service";

export type InviteCreated = ActionResult & { link?: string };

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : BUILD_SITE_URL || "";
}

export async function createInviteAction(_prev: InviteCreated, formData: FormData): Promise<InviteCreated> {
  const role = str(formData, "role") as WorkspaceRole;
  const values = {
    role,
    teamId: str(formData, "teamId"),
    expiresInDays: str(formData, "expiresInDays"),
    maxUses: str(formData, "maxUses"),
    note: str(formData, "note"),
  };
  if (!workspaceRoles.includes(role)) return { fieldErrors: { role: "Choose a role." }, values };
  if (values.note.length > 120) return { fieldErrors: { note: "Use at most 120 characters." }, values };
  try {
    const actor = await actorFromForm(formData);
    const { token } = await createInvite(actor, {
      role,
      teamId: optional(formData, "teamId"),
      expiresInDays: Number(values.expiresInDays),
      maxUses: Number(values.maxUses),
      note: optional(formData, "note"),
    });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, link: `${await origin()}/join/${token}`, values };
  } catch (e) {
    return toActionError(e, values);
  }
}

export async function revokeInviteAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const actor = await actorFromForm(formData);
    await revokeInvite(actor, str(formData, "inviteId"));
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function acceptInviteAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const token = str(formData, "token");
  const me = await requireUser(`/join/${token}`);
  let href: string;
  try {
    const result = await acceptInvite(token, me.id);
    href = result.alreadyMember ? `/w/${result.slug}` : `/w/${result.slug}/onboarding`;
  } catch (e) {
    return toActionError(e);
  }
  redirect(href);
}
