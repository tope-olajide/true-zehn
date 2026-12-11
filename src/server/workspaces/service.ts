import "server-only";
import { and, asc, eq, like } from "drizzle-orm";
import { getDb } from "@/server/db";
import { auditLogs, workspaceMembers, workspaces, type WorkspaceRole } from "@/server/db/schema";
import { slugify } from "@/server/auth/rules";

export type MyWorkspace = {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  isDemo: boolean;
  timezone: string;
};

/** Workspaces the user is an active member of (templates are never listed). FR-004. */
export async function listMyWorkspaces(userId: string): Promise<MyWorkspace[]> {
  return getDb()
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      role: workspaceMembers.role,
      isDemo: workspaces.isDemo,
      timezone: workspaces.timezone,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(
      and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.status, "active"), eq(workspaces.isTemplate, false)),
    )
    .orderBy(asc(workspaces.name));
}

/** Resolves a workspace by slug only if the user is an active member; otherwise null (never leaks existence). */
export async function getMemberWorkspace(slug: string, userId: string): Promise<MyWorkspace | null> {
  const [row] = await getDb()
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      role: workspaceMembers.role,
      isDemo: workspaces.isDemo,
      timezone: workspaces.timezone,
    })
    .from(workspaces)
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        eq(workspaces.slug, slug),
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.status, "active"),
        eq(workspaces.isTemplate, false),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function uniqueSlug(base: string): Promise<string> {
  const taken = new Set(
    (await getDb().select({ slug: workspaces.slug }).from(workspaces).where(like(workspaces.slug, `${base}%`))).map(
      (r) => r.slug,
    ),
  );
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

/** Creates a workspace and makes the creator its owner, in one transaction (FR-001, FR-002). */
export async function createWorkspace(input: { name: string; timezone: string; userId: string }): Promise<MyWorkspace> {
  const slug = await uniqueSlug(slugify(input.name));
  return getDb().transaction(async (tx) => {
    const [ws] = await tx
      .insert(workspaces)
      .values({ name: input.name, slug, timezone: input.timezone, createdBy: input.userId })
      .returning();
    await tx.insert(workspaceMembers).values({ workspaceId: ws.id, userId: input.userId, role: "owner" });
    await tx
      .insert(auditLogs)
      .values({ workspaceId: ws.id, actorId: input.userId, action: "workspace.created", targetType: "workspace", targetId: ws.id });
    return { id: ws.id, name: ws.name, slug: ws.slug, role: "owner", isDemo: ws.isDemo, timezone: ws.timezone };
  });
}
