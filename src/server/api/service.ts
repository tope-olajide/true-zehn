import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { requireAgent } from "@/server/agents/service";
import { ensureBot } from "@/server/connectors/engine";
import { getDb } from "@/server/db";
import { activities, customSources, personalAccessTokens, teams, user, webhookDeliveries, webhookEndpoints, workspaceMembers, workspaces, WEBHOOK_EVENTS, type SourceMapping, type WebhookEvent } from "@/server/db/schema";
import { API_SCOPES, type ApiScope, type TokenScopeValue } from "@/server/db/schema/agents";
import { ServiceError } from "@/server/errors";
import { encrypt } from "@/server/github/crypto";
import { hashToken, newToken } from "@/server/security/tokens";
import type { Actor } from "@/server/workspaces/service";
import { API_KEY_PREFIX, applyMapping, hasScope, mappingProblem, parseApiKey, sourceSlug, WEBHOOK_SECRET_PREFIX, webhookUrlProblem } from "./rules";
import { emitEvent, queuePing } from "./webhooks";

/**
 * Public API (Task 32): personal API keys with scopes, outbound webhooks, and custom sources.
 * A key acts as the person who made it, with exactly their current role and visibility.
 */

const MAX_KEYS = 10;
const isApiScope = (s: string): s is ApiScope => (API_SCOPES as readonly string[]).includes(s);

// API keys ------------------------------------------------------------------------------------------

export async function createApiKey(actor: Actor, input: { name: string; scopes: string[]; days: number }): Promise<{ token: string }> {
  assertCan(actor.role, "workspace.view");
  const scopes = [...new Set(input.scopes.filter(isApiScope))];
  if (!scopes.length) throw new ServiceError("Pick at least one permission.", "scopes");
  if (actor.role === "read_only" && scopes.some((s) => s.endsWith(":write"))) throw new ServiceError("Your role is read-only, so keys can only read.", "scopes");
  if (scopes.includes("sources:write") && actor.role !== "owner" && actor.role !== "admin") throw new ServiceError("Only admins can send events to custom sources.", "scopes");
  const days = [30, 90, 365].includes(input.days) ? input.days : 90;
  const db = getDb();
  const live = await db.select({ id: personalAccessTokens.id, scopes: personalAccessTokens.scopes }).from(personalAccessTokens).where(and(eq(personalAccessTokens.memberId, actor.memberId), isNull(personalAccessTokens.revokedAt), gt(personalAccessTokens.expiresAt, new Date())));
  if (live.filter((t) => t.scopes.some((s) => isApiScope(s))).length >= MAX_KEYS) throw new ServiceError(`You can have ${MAX_KEYS} API keys. Revoke one first.`, "name");
  const secret = newToken();
  const name = input.name.trim().slice(0, 60) || "API key";
  await db.insert(personalAccessTokens).values({ workspaceId: actor.workspaceId, memberId: actor.memberId, name, tokenHash: hashToken(secret), prefix: `${API_KEY_PREFIX}${secret.slice(0, 4)}`, scopes, expiresAt: new Date(Date.now() + days * 86_400_000), createdBy: actor.userId });
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "api_key.created", targetType: "token", metadata: { name, scopes } });
  return { token: `${API_KEY_PREFIX}${secret}` };
}

/**
 * API and MCP keys for an agent teammate (FR-099, FR-100): the key acts as the agent, with the
 * agent's own role and teams, never the person who created it. Creator or admin only.
 */
export async function createAgentApiKey(actor: Actor, agentMemberId: string, input: { name: string; scopes: string[]; days: number }): Promise<string> {
  const a = await requireAgent(actor, agentMemberId);
  if (a.status !== "active") throw new ServiceError("Turn the agent back on before issuing a key.");
  const db = getDb();
  const [m] = await db.select({ role: workspaceMembers.role }).from(workspaceMembers).where(eq(workspaceMembers.id, agentMemberId)).limit(1);
  const scopes = [...new Set(input.scopes.filter(isApiScope))].filter((s) => s !== "sources:write" && (m?.role !== "read_only" || !s.endsWith(":write")));
  if (!scopes.length) throw new ServiceError("Pick at least one permission the agent's role allows.", "scopes");
  const secret = newToken();
  const days = [30, 90, 365].includes(input.days) ? input.days : 90;
  await db.insert(personalAccessTokens).values({ workspaceId: actor.workspaceId, memberId: agentMemberId, name: input.name.trim().slice(0, 60) || "MCP key", tokenHash: hashToken(secret), prefix: `${API_KEY_PREFIX}${secret.slice(0, 4)}`, scopes, expiresAt: new Date(Date.now() + days * 86_400_000), createdBy: actor.userId });
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "agent.api_key_created", targetType: "agent", targetId: agentMemberId, metadata: { scopes } });
  return `${API_KEY_PREFIX}${secret}`;
}

export async function listApiKeys(actor: Actor) {
  const rows = await getDb()
    .select({ id: personalAccessTokens.id, name: personalAccessTokens.name, prefix: personalAccessTokens.prefix, scopes: personalAccessTokens.scopes, expiresAt: personalAccessTokens.expiresAt, lastUsedAt: personalAccessTokens.lastUsedAt, createdAt: personalAccessTokens.createdAt })
    .from(personalAccessTokens)
    .where(and(eq(personalAccessTokens.memberId, actor.memberId), isNull(personalAccessTokens.revokedAt)))
    .orderBy(desc(personalAccessTokens.createdAt));
  return rows.filter((r) => r.scopes.some((s) => isApiScope(s)));
}

export async function revokeApiKey(actor: Actor, id: string): Promise<void> {
  await getDb().update(personalAccessTokens).set({ revokedAt: new Date() }).where(and(eq(personalAccessTokens.id, id), eq(personalAccessTokens.memberId, actor.memberId)));
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "api_key.revoked", targetType: "token", targetId: id });
}

export type ApiAuth = { actor: Actor; tokenId: string; scopes: TokenScopeValue[]; isAgent: boolean };

/** Resolves a Bearer API key. Agents' tokens can't be API keys; disabled people and members fail. */
export async function authApi(header: string | null, needed: ApiScope | null): Promise<{ ok: true; auth: ApiAuth } | { ok: false; status: 401 | 403; error: string }> {
  const secret = parseApiKey(header);
  if (!secret) return { ok: false, status: 401, error: "Send Authorization: Bearer tzak_… (create a key in Settings → API and webhooks)." };
  const db = getDb();
  const [row] = await db
    .select({ id: personalAccessTokens.id, scopes: personalAccessTokens.scopes, expiresAt: personalAccessTokens.expiresAt, revokedAt: personalAccessTokens.revokedAt, memberId: workspaceMembers.id, role: workspaceMembers.role, memberStatus: workspaceMembers.status, userId: user.id, memberType: user.memberType, disabledAt: user.disabledAt, workspaceId: workspaces.id, slug: workspaces.slug })
    .from(personalAccessTokens)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, personalAccessTokens.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .innerJoin(workspaces, eq(workspaces.id, personalAccessTokens.workspaceId))
    .where(eq(personalAccessTokens.tokenHash, hashToken(secret)))
    .limit(1);
  if (!row || row.revokedAt || row.expiresAt < new Date() || !row.scopes.some((s) => isApiScope(s))) return { ok: false, status: 401, error: "That API key is unknown, expired or revoked." };
  if (row.memberStatus !== "active" || row.disabledAt) return { ok: false, status: 403, error: "The person who owns this key no longer has access." };
  if (needed && !hasScope(row.scopes, needed)) return { ok: false, status: 403, error: `This key doesn't have the ${needed} permission.` };
  await db.update(personalAccessTokens).set({ lastUsedAt: new Date() }).where(eq(personalAccessTokens.id, row.id));
  return { ok: true, auth: { actor: { userId: row.userId, memberId: row.memberId, workspaceId: row.workspaceId, workspaceSlug: row.slug, role: row.role }, tokenId: row.id, scopes: row.scopes, isAgent: row.memberType === "agent" } };
}

// Webhooks ------------------------------------------------------------------------------------------

const isEvent = (e: string): e is WebhookEvent => (WEBHOOK_EVENTS as readonly string[]).includes(e);

export async function createWebhook(actor: Actor, input: { url: string; description: string; events: string[] }): Promise<{ secret: string }> {
  assertCan(actor.role, "workspace.update");
  const problem = webhookUrlProblem(input.url);
  if (problem) throw new ServiceError(problem, "url");
  const events = [...new Set(input.events.filter(isEvent))];
  if (!events.length) throw new ServiceError("Pick at least one event.", "events");
  const db = getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(webhookEndpoints).where(eq(webhookEndpoints.workspaceId, actor.workspaceId));
  if (n >= 10) throw new ServiceError("A workspace can have 10 webhooks. Delete one first.", "url");
  const secret = `${WEBHOOK_SECRET_PREFIX}${randomBytes(24).toString("base64url")}`;
  await db.insert(webhookEndpoints).values({ workspaceId: actor.workspaceId, url: input.url.trim(), description: input.description.trim().slice(0, 100) || null, events, secret: encrypt(secret), createdBy: actor.userId });
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "webhook.created", targetType: "webhook", metadata: { url: new URL(input.url).host, events } });
  return { secret };
}

export async function listWebhooks(actor: Actor) {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  const eps = await db.select({ id: webhookEndpoints.id, url: webhookEndpoints.url, description: webhookEndpoints.description, events: webhookEndpoints.events, status: webhookEndpoints.status, failures: webhookEndpoints.failures, lastError: webhookEndpoints.lastError, lastSuccessAt: webhookEndpoints.lastSuccessAt, createdAt: webhookEndpoints.createdAt }).from(webhookEndpoints).where(eq(webhookEndpoints.workspaceId, actor.workspaceId)).orderBy(desc(webhookEndpoints.createdAt));
  const recent = await Promise.all(
    eps.map((e) =>
      db.select({ id: webhookDeliveries.id, event: webhookDeliveries.event, status: webhookDeliveries.status, attempts: webhookDeliveries.attempts, responseStatus: webhookDeliveries.responseStatus, lastError: webhookDeliveries.lastError, createdAt: webhookDeliveries.createdAt }).from(webhookDeliveries).where(eq(webhookDeliveries.endpointId, e.id)).orderBy(desc(webhookDeliveries.createdAt)).limit(5),
    ),
  );
  return eps.map((e, i) => ({ ...e, recent: recent[i] }));
}

async function ownEndpoint(actor: Actor, id: string) {
  assertCan(actor.role, "workspace.update");
  const [e] = await getDb().select().from(webhookEndpoints).where(and(eq(webhookEndpoints.id, id), eq(webhookEndpoints.workspaceId, actor.workspaceId))).limit(1);
  if (!e) throw new ServiceError("That webhook doesn't exist.");
  return e;
}

export async function webhookOp(actor: Actor, id: string, op: "ping" | "enable" | "disable" | "delete" | "rotate"): Promise<string> {
  const e = await ownEndpoint(actor, id);
  const db = getDb();
  if (op === "ping") {
    await queuePing(e.id, actor.workspaceSlug);
    const [d] = await db.select({ status: webhookDeliveries.status, responseStatus: webhookDeliveries.responseStatus, lastError: webhookDeliveries.lastError }).from(webhookDeliveries).where(eq(webhookDeliveries.endpointId, e.id)).orderBy(desc(webhookDeliveries.createdAt)).limit(1);
    return d?.status === "sent" ? `Test delivered (HTTP ${d.responseStatus}).` : `Test failed: ${d?.lastError ?? "no response"}.`;
  }
  if (op === "delete") {
    await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, e.id));
    await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "webhook.deleted", targetType: "webhook", targetId: e.id });
    return "Webhook deleted";
  }
  if (op === "rotate") {
    const secret = `${WEBHOOK_SECRET_PREFIX}${randomBytes(24).toString("base64url")}`;
    await db.update(webhookEndpoints).set({ secret: encrypt(secret) }).where(eq(webhookEndpoints.id, e.id));
    return `New signing secret (shown once): ${secret}`;
  }
  await db.update(webhookEndpoints).set({ status: op === "enable" ? "active" : "disabled", ...(op === "enable" ? { failures: 0, lastError: null } : {}) }).where(eq(webhookEndpoints.id, e.id));
  return op === "enable" ? "Webhook turned on" : "Webhook turned off";
}

// Custom sources ------------------------------------------------------------------------------------

export async function createSource(actor: Actor, input: { name: string; mapping: Partial<SourceMapping>; teamId: string | null }): Promise<{ slug: string }> {
  assertCan(actor.role, "workspace.update");
  const name = input.name.trim().slice(0, 60);
  const slug = sourceSlug(name);
  if (slug.length < 2) throw new ServiceError("Name the source, like \"Deploy bot\".", "name");
  const problem = mappingProblem(input.mapping);
  if (problem) throw new ServiceError(problem, "mapping");
  const db = getDb();
  if (input.teamId) {
    const [t] = await db.select({ id: teams.id }).from(teams).where(and(eq(teams.id, input.teamId), eq(teams.workspaceId, actor.workspaceId))).limit(1);
    if (!t) throw new ServiceError("Choose a team from this workspace.", "teamId");
  }
  const [dup] = await db.select({ id: customSources.id }).from(customSources).where(and(eq(customSources.workspaceId, actor.workspaceId), eq(customSources.slug, slug))).limit(1);
  if (dup) throw new ServiceError("A source with that name exists.", "name");
  const bot = await ensureBot(actor.workspaceId, name);
  await db.insert(customSources).values({ workspaceId: actor.workspaceId, name, slug, mapping: input.mapping as SourceMapping, teamId: input.teamId, botMemberId: bot, createdBy: actor.userId });
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "custom_source.created", targetType: "source", metadata: { slug } });
  return { slug };
}

export async function listSources(actor: Actor) {
  return getDb().select().from(customSources).where(eq(customSources.workspaceId, actor.workspaceId)).orderBy(customSources.name);
}

export async function deleteSource(actor: Actor, id: string): Promise<void> {
  assertCan(actor.role, "workspace.update");
  await getDb().delete(customSources).where(and(eq(customSources.id, id), eq(customSources.workspaceId, actor.workspaceId)));
}

/**
 * Ingests events for a custom source: each is mapped, credited to the member with that verified
 * email (or the source's own agent member), and inserted once per external id.
 */
export async function ingestSourceEvents(auth: ApiAuth, slug: string, events: unknown[]): Promise<{ inserted: number; duplicates: number; skipped: { index: number; reason: string }[] }> {
  if (auth.actor.role !== "owner" && auth.actor.role !== "admin") throw new ForbiddenError("Only admins' keys can send events to custom sources.");
  const db = getDb();
  const [src] = await db.select().from(customSources).where(and(eq(customSources.workspaceId, auth.actor.workspaceId), eq(customSources.slug, slug))).limit(1);
  if (!src) throw new ServiceError(`No custom source called "${slug}". Create it in Settings → API and webhooks.`);
  const skipped: { index: number; reason: string }[] = [];
  const mapped = events.slice(0, 100).flatMap((e, index) => {
    const r = applyMapping(src.mapping, e);
    if (!r.ok) {
      skipped.push({ index, reason: r.reason });
      return [];
    }
    return [r.value];
  });
  const emails = [...new Set(mapped.map((m) => m.userEmail).filter(Boolean) as string[])];
  const people = emails.length
    ? await db
        .select({ memberId: workspaceMembers.id, email: user.email })
        .from(workspaceMembers)
        .innerJoin(user, eq(user.id, workspaceMembers.userId))
        .where(and(eq(workspaceMembers.workspaceId, auth.actor.workspaceId), eq(workspaceMembers.status, "active"), eq(user.emailVerified, true), inArray(sql`lower(${user.email})`, emails)))
    : [];
  const byEmail = new Map(people.map((p) => [p.email.toLowerCase(), p.memberId]));
  const bot = src.botMemberId ?? (await ensureBot(auth.actor.workspaceId, src.name));
  let inserted = 0;
  for (const m of mapped) {
    const rows = await db
      .insert(activities)
      .values({ workspaceId: auth.actor.workspaceId, actorMemberId: (m.userEmail && byEmail.get(m.userEmail)) || bot, teamId: src.teamId, source: `custom:${src.slug}`, externalId: m.externalId, url: m.url, kind: m.kind, title: m.title, body: m.body, visibility: src.teamId ? "team" : "workspace", occurredAt: m.occurredAt, idempotencyKey: `custom:${src.id}:${m.externalId}`, metadata: { customSource: src.name } })
      .onConflictDoNothing({ target: [activities.workspaceId, activities.idempotencyKey] })
      .returning({ id: activities.id });
    if (rows.length) {
      inserted++;
      if (!src.teamId) await emitEvent(auth.actor.workspaceId, "activity.created", { id: rows[0].id, kind: m.kind, title: m.title, url: m.url, source: `custom:${src.slug}`, occurred_at: m.occurredAt.toISOString() });
    }
  }
  await db.update(customSources).set({ lastEventAt: new Date() }).where(eq(customSources.id, src.id));
  return { inserted, duplicates: mapped.length - inserted, skipped };
}
