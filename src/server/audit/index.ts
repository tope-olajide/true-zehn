import "server-only";
import { and, desc, eq, lt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { auditLogs, user } from "@/server/db/schema";
import { assertCan } from "@/server/authz/policy";
import type { Actor } from "@/server/workspaces/service";

export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type AuditEntry = {
  workspaceId?: string | null;
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
};

/** Records a sensitive action (FR-074). Pass the transaction so the entry commits with the change. */
export async function audit(db: Db | Tx, entry: AuditEntry): Promise<void> {
  await db.insert(auditLogs).values({
    workspaceId: entry.workspaceId ?? null,
    actorId: entry.actorId,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    metadata: entry.metadata ?? {},
  });
}

export type AuditRow = {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  actorName: string | null;
  actorUsername: string | null;
};

export const AUDIT_PAGE = 50;

/** Workspace audit history, newest first, keyset-paged by created_at. Admins and owners only. */
export async function listAudit(actor: Actor, before?: Date): Promise<AuditRow[]> {
  assertCan(actor.role, "audit.view");
  return getDb()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
      actorName: user.name,
      actorUsername: user.username,
    })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.actorId))
    .where(and(eq(auditLogs.workspaceId, actor.workspaceId), before ? lt(auditLogs.createdAt, before) : undefined))
    .orderBy(desc(auditLogs.createdAt))
    .limit(AUDIT_PAGE + 1);
}
