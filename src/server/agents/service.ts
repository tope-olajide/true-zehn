import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/server/db";
import { agents, personalAccessTokens, user, workspaceMembers, type AgentScope } from "@/server/db/schema";
import { placeholderEmail } from "@/server/auth/rules";
import { audit } from "@/server/audit";
import { assertCan, can, ForbiddenError } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import { hashToken, newToken } from "@/server/security/tokens";
import type { Actor } from "@/server/workspaces/service";
import { TOKEN_PREFIX } from "./rules";
import { putTokenEntry, revokeTokenEntry } from "./store";

const creator = alias(workspaceMembers, "creator");
const creatorUser = alias(user, "creator_user");

export async function listAgents(actor: Actor) {
  const db = getDb();
  const rows = await db
    .select({
      memberId: agents.memberId,
      description: agents.description,
      createdAt: agents.createdAt,
      createdByMemberId: agents.createdByMemberId,
      creatorName: creatorUser.name,
      name: user.name,
      role: workspaceMembers.role,
      status: workspaceMembers.status,
    })
    .from(agents)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, agents.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(creator, eq(creator.id, agents.createdByMemberId))
    .leftJoin(creatorUser, eq(creatorUser.id, creator.userId))
    .where(eq(agents.workspaceId, actor.workspaceId))
    .orderBy(asc(user.name));
  const ids = rows.map((r) => r.memberId);
  const tokens = ids.length
    ? await db
        .select({ id: personalAccessTokens.id, memberId: personalAccessTokens.memberId, name: personalAccessTokens.name, prefix: personalAccessTokens.prefix, scopes: personalAccessTokens.scopes, expiresAt: personalAccessTokens.expiresAt, lastUsedAt: personalAccessTokens.lastUsedAt, revokedAt: personalAccessTokens.revokedAt })
        .from(personalAccessTokens)
        .where(inArray(personalAccessTokens.memberId, ids))
        .orderBy(desc(personalAccessTokens.createdAt))
    : [];
  return rows.map((r) => ({ ...r, canManage: canManageAgent(actor, r.createdByMemberId), tokens: tokens.filter((t) => t.memberId === r.memberId) }));
}

/** The agent's creator and workspace admins manage it (FR-099). */
function canManageAgent(actor: Actor, createdByMemberId: string | null): boolean {
  return createdByMemberId === actor.memberId || can(actor.role, "members.manage");
}

export async function requireAgent(actor: Actor, memberId: string) {
  const [a] = await getDb()
    .select({ memberId: agents.memberId, createdByMemberId: agents.createdByMemberId, userId: workspaceMembers.userId, status: workspaceMembers.status })
    .from(agents)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, agents.memberId))
    .where(and(eq(agents.workspaceId, actor.workspaceId), eq(agents.memberId, memberId)))
    .limit(1);
  if (!a) throw new ServiceError("That agent doesn't exist.");
  if (!canManageAgent(actor, a.createdByMemberId)) throw new ForbiddenError("Only the agent's creator or an admin can manage it.");
  return a;
}

/**
 * Creates an agent member. Agents get their own role (member or read-only, never admin), can't
 * sign in on the web (session hook), and act only through scoped tokens.
 */
export async function createAgent(actor: Actor, input: { name: string; description: string | null; role: "member" | "read_only" }): Promise<string> {
  assertCan(actor.role, "content.write");
  const db = getDb();
  const userId = crypto.randomUUID();
  return db.transaction(async (tx) => {
    await tx.insert(user).values({ id: userId, name: input.name, email: placeholderEmail(userId), emailIsPlaceholder: true, memberType: "agent" });
    const [m] = await tx.insert(workspaceMembers).values({ workspaceId: actor.workspaceId, userId, role: input.role, title: "Agent", onboardedAt: new Date() }).returning({ id: workspaceMembers.id });
    await tx.insert(agents).values({ memberId: m.id, workspaceId: actor.workspaceId, description: input.description, createdByMemberId: actor.memberId });
    await audit(tx, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "agent.created", targetType: "agent", targetId: m.id, metadata: { name: input.name, role: input.role } });
    return m.id;
  });
}

/** Issues a token. The raw value is returned once; the database keeps only its hash. */
export async function createToken(actor: Actor, agentMemberId: string, input: { name: string; scopes: AgentScope[]; days: number }): Promise<string> {
  const a = await requireAgent(actor, agentMemberId);
  if (a.status !== "active") throw new ServiceError("Turn the agent back on before issuing a token.");
  const db = getDb();
  const live = await db.select({ id: personalAccessTokens.id }).from(personalAccessTokens).where(and(eq(personalAccessTokens.memberId, agentMemberId), isNull(personalAccessTokens.revokedAt), gt(personalAccessTokens.expiresAt, new Date())));
  if (live.length >= 5) throw new ServiceError("An agent can have up to 5 active tokens. Revoke one first.");
  const secret = newToken();
  const hash = hashToken(secret);
  const expiresAt = new Date(Date.now() + input.days * 86_400_000);
  const [row] = await db
    .insert(personalAccessTokens)
    .values({ workspaceId: actor.workspaceId, memberId: agentMemberId, name: input.name, tokenHash: hash, prefix: secret.slice(0, 6), scopes: input.scopes, expiresAt, createdBy: actor.userId })
    .returning({ id: personalAccessTokens.id });
  await putTokenEntry(hash, { tokenId: row.id, workspaceId: actor.workspaceId, memberId: agentMemberId, scopes: input.scopes, expiresAt: expiresAt.toISOString() });
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "agent.token_created", targetType: "agent", targetId: agentMemberId, metadata: { name: input.name, scopes: input.scopes, days: input.days } });
  return `${TOKEN_PREFIX}${secret}`;
}

export async function revokeToken(actor: Actor, tokenId: string): Promise<void> {
  const db = getDb();
  const [t] = await db.select({ memberId: personalAccessTokens.memberId, hash: personalAccessTokens.tokenHash }).from(personalAccessTokens).where(and(eq(personalAccessTokens.workspaceId, actor.workspaceId), eq(personalAccessTokens.id, tokenId))).limit(1);
  if (!t) throw new ServiceError("That token doesn't exist.");
  await requireAgent(actor, t.memberId);
  await revokeTokenEntry(t.hash);
  await db.update(personalAccessTokens).set({ revokedAt: new Date() }).where(eq(personalAccessTokens.id, tokenId));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "agent.token_revoked", targetType: "agent", targetId: t.memberId });
}

/** Turning an agent off removes its tokens from the edge index at once; turning it on restores live ones. */
export async function setAgentActive(actor: Actor, agentMemberId: string, active: boolean): Promise<void> {
  await requireAgent(actor, agentMemberId);
  const db = getDb();
  await db.update(workspaceMembers).set({ status: active ? "active" : "disabled", updatedAt: new Date() }).where(eq(workspaceMembers.id, agentMemberId));
  const tokens = await db.select().from(personalAccessTokens).where(and(eq(personalAccessTokens.memberId, agentMemberId), isNull(personalAccessTokens.revokedAt), gt(personalAccessTokens.expiresAt, new Date())));
  for (const t of tokens) {
    if (active) await putTokenEntry(t.tokenHash, { tokenId: t.id, workspaceId: t.workspaceId, memberId: t.memberId, scopes: t.scopes.filter((s): s is AgentScope => s !== "library:write"), expiresAt: t.expiresAt.toISOString() });
    else await revokeTokenEntry(t.tokenHash);
  }
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: active ? "agent.enabled" : "agent.disabled", targetType: "agent", targetId: agentMemberId });
}

/** Deletes the agent and its tokens. Its past work stays, attributed to a former member. */
export async function deleteAgent(actor: Actor, agentMemberId: string): Promise<void> {
  const a = await requireAgent(actor, agentMemberId);
  const db = getDb();
  const tokens = await db.select({ hash: personalAccessTokens.tokenHash }).from(personalAccessTokens).where(eq(personalAccessTokens.memberId, agentMemberId));
  for (const t of tokens) await revokeTokenEntry(t.hash);
  await db.update(workspaceMembers).set({ status: "disabled", updatedAt: new Date() }).where(eq(workspaceMembers.id, agentMemberId));
  await db.delete(personalAccessTokens).where(eq(personalAccessTokens.memberId, agentMemberId));
  await db.delete(agents).where(eq(agents.memberId, agentMemberId));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "agent.deleted", targetType: "agent", targetId: agentMemberId, metadata: { userId: a.userId } });
}
