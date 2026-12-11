import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/server/auth/session";
import type { ShellUser, ShellWorkspace } from "@/components/shell/types";
import { getMemberWorkspace, listMyWorkspaces } from "./service";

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
  const toShell = (w: typeof workspace): ShellWorkspace => ({ id: w.id, name: w.name, slug: w.slug, role: w.role, isDemo: w.isDemo });
  return { user, shellUser, workspace, shellWorkspace: toShell(workspace), shellWorkspaces: workspaces.map(toShell) };
});
