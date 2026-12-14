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
  memberId: string;
  isDemo: boolean;
  timezone: string;
  weekStart: number;
  dateFormat: string;
  onboardingCompletedAt: Date | null;
  onboardedAt: Date | null;
};

/**
 * The resolved caller inside a workspace. Every workspace service takes an Actor, and every query
 * filters by `actor.workspaceId`, so ids posted from another workspace never match (FR-004).
 */
export type Actor = { userId: string; memberId: string; workspaceId: string; workspaceSlug: string; role: WorkspaceRole };

export function toActor(ws: MyWorkspace, userId: string): Actor {
  return { userId, memberId: ws.memberId, workspaceId: ws.id, workspaceSlug: ws.slug, role: ws.role };
}

const columns = {
  id: workspaces.id,
  name: workspaces.name,
  slug: workspaces.slug,
  role: workspaceMembers.role,
  memberId: workspaceMembers.id,
  isDemo: workspaces.isDemo,
  timezone: workspaces.timezone,
  weekStart: workspaces.weekStart,
  dateFormat: workspaces.dateFormat,
  onboardingCompletedAt: workspaces.onboardingCompletedAt,
  onboardedAt: workspaceMembers.onboardedAt,
};

/** Workspaces the user is an active member of (templates are never listed). FR-004. */
export async function listMyWorkspaces(userId: string): Promise<MyWorkspace[]> {
  return getDb()
    .select(columns)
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
    .select(columns)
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
export async function createWorkspace(input: { name: string; timezone: string; userId: string }): Promise<{ slug: string }> {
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
    return { slug: ws.slug };
  });
}
