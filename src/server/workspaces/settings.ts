import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { workspaceMembers, workspaces } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { assertCan, can } from "@/server/authz/policy";
import { isValidTimeZone } from "@/lib/time";
import type { Actor } from "./service";

export const DATE_FORMATS = {
  medium: "Dec 11, 2026",
  iso: "2026-12-11",
  dmy: "11/12/2026",
  mdy: "12/11/2026",
} as const;
export type DateFormat = keyof typeof DATE_FORMATS;

export const workspaceSettingsSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Use at most 60 characters."),
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone."),
  weekStart: z.coerce.number().int().min(0).max(6),
  dateFormat: z.enum(Object.keys(DATE_FORMATS) as [DateFormat, ...DateFormat[]], "Choose a date format."),
});
export type WorkspaceSettings = z.infer<typeof workspaceSettingsSchema>;

/** The workspace address (slug) never changes on rename, so links keep working. */
export async function updateWorkspaceSettings(actor: Actor, input: WorkspaceSettings): Promise<void> {
  assertCan(actor.role, "workspace.update");
  await getDb().transaction(async (tx) => {
    await tx.update(workspaces).set({ ...input, updatedAt: new Date() }).where(eq(workspaces.id, actor.workspaceId));
    await audit(tx, {
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: "workspace.updated",
      targetType: "workspace",
      targetId: actor.workspaceId,
      metadata: input,
    });
  });
}

/** Marks the actor's onboarding finished; an admin finishing it also completes workspace setup. */
export async function completeOnboarding(actor: Actor): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db
    .update(workspaceMembers)
    .set({ onboardedAt: now, updatedAt: now })
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)));
  if (can(actor.role, "workspace.update")) {
    await db
      .update(workspaces)
      .set({ onboardingCompletedAt: now })
      .where(and(eq(workspaces.id, actor.workspaceId), isNull(workspaces.onboardingCompletedAt)));
  }
}

export async function setJobRole(actor: Actor, jobRole: string | null): Promise<void> {
  await getDb()
    .update(workspaceMembers)
    .set({ jobRole, updatedAt: new Date() })
    .where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, actor.memberId)));
}
