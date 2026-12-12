import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/server/auth/session";
import type { ShellUser, ShellWorkspace } from "@/components/shell/types";
import { getMemberWorkspace, listMyWorkspaces, toActor, type Actor, type MyWorkspace } from "./service";

/**
 * Resolves the signed-in user and the workspace in the URL, once per request.
 * Non-members get a 404 so workspace existence never leaks (FR-004).
 */
export const requireWorkspace = cache(async (slug: string) => {
  const user = await requireUser(`/w/${slug}`);
  const [workspace, workspaces] = await Promise.all([getMemberWorkspace(slug, user.id), listMyWorkspaces(user.id)]);
  if (!workspace) notFound();
  const shellUser: ShellUser = {
    id: user.id,
    name: user.name,
    username: user.username,
    isOwner: user.instanceRole === "owner",
    isJudge: user.isJudge,
  };
  const toShell = (w: MyWorkspace): ShellWorkspace => ({ id: w.id, name: w.name, slug: w.slug, role: w.role, isDemo: w.isDemo });
  const actor: Actor = toActor(workspace, user.id);
  return { user, shellUser, workspace, actor, shellWorkspace: toShell(workspace), shellWorkspaces: workspaces.map(toShell) };
});

/**
 * For server actions: resolves the actor from the posted workspace slug and the session.
 * Returns null for non-members, so actions answer with a generic error and never leak existence.
 */
export async function actorFor(slug: string): Promise<Actor | null> {
  const user = await requireUser();
  const ws = await getMemberWorkspace(slug, user.id);
  return ws ? toActor(ws, user.id) : null;
}
