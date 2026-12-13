import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import { assertCan } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { integrationApps, integrationConnections, memberIdentityLinks, syncRuns, teams, workspaceMembers } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { decrypt, encrypt, signState, verifyState } from "@/server/github/crypto";
import { getMemberWorkspace, toActor, type Actor } from "@/server/workspaces/service";
import { exchangeCode, getLinearApp, linearQuery, revokeToken, type LinearTokens } from "./api";
import { sendLinearEvent } from "./events";
import { VIEWER_QUERY } from "./normalize";
import { deleteLinearWebhookSecret, saveLinearWebhookSecret } from "./store";
import { ensureLinearBot, reattributeLinear, seenLinearUsers } from "./sync";

/**
 * Linear connector (Task 29): the instance owner registers one Linear OAuth app; workspace admins
 * connect their Linear organization; completed issues from the last 12 months import in the
 * background, then arrive by webhook. Read-only: TrueZehn never writes to Linear.
 */

function stateSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}

export const linearRedirect = (origin: string) => `${origin}/api/integrations/linear/callback`;
export const linearWebhookUrl = (origin: string) => `${origin}/api/webhooks/linear`;

export async function linearAppStatus() {
  const [r] = await getDb().select({ appId: integrationApps.appId, createdAt: integrationApps.createdAt }).from(integrationApps).where(eq(integrationApps.provider, "linear")).limit(1);
  return r ?? null;
}

/** Owner: saves the Linear OAuth app's credentials (encrypted) and the webhook signing secret (also in Blobs). */
export async function setupLinearApp(ownerId: string, input: { clientId: string; clientSecret: string; webhookSecret: string }): Promise<void> {
  const clientId = input.clientId.trim();
  const clientSecret = input.clientSecret.trim();
  const webhookSecret = input.webhookSecret.trim();
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(clientId)) throw new ServiceError("Paste the Client ID from Linear → Settings → API → your application.", "clientId");
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(clientSecret)) throw new ServiceError("Paste the Client Secret from the same page.", "clientSecret");
  if (!/^lin_wh_[A-Za-z0-9]{20,}$/.test(webhookSecret) && !/^[A-Za-z0-9_-]{24,}$/.test(webhookSecret)) throw new ServiceError("Paste the webhook signing secret shown under the application's Webhooks section.", "webhookSecret");
  const values = { provider: "linear", appId: clientId, slug: "linear", name: "TrueZehn for Linear", htmlUrl: "https://linear.app/settings/api/applications", secrets: encrypt(JSON.stringify({ clientSecret, webhookSecret })), createdBy: ownerId, createdAt: new Date() };
  const db = getDb();
  await db.insert(integrationApps).values(values).onConflictDoUpdate({ target: integrationApps.provider, set: values });
  await saveLinearWebhookSecret(webhookSecret);
  await audit(db, { actorId: ownerId, action: "instance.linear.configured", targetType: "instance", targetId: "1" });
}

export async function removeLinearApp(ownerId: string): Promise<void> {
  const db = getDb();
  await db.delete(integrationApps).where(eq(integrationApps.provider, "linear"));
  await deleteLinearWebhookSecret();
  await audit(db, { actorId: ownerId, action: "instance.linear.removed", targetType: "instance", targetId: "1" });
}

export async function linearInstallUrl(actor: Actor, origin: string): Promise<string> {
  assertCan(actor.role, "workspace.update");
  const app = await getLinearApp();
  if (!app) throw new ServiceError("The instance owner hasn't set up the Linear app yet.");
  const state = signState({ purpose: "linear", ws: actor.workspaceSlug, user: actor.userId }, stateSecret(), 1800);
  const q = new URLSearchParams({ client_id: app.clientId, redirect_uri: linearRedirect(origin), response_type: "code", scope: "read", state, prompt: "consent" });
  return `https://linear.app/oauth/authorize?${q}`;
}

export async function completeLinearInstall(input: { state: string | null; code: string | null; origin: string; userId: string | null }): Promise<{ slug: string | null; result: "connected" | "expired" | "denied" | "failed" }> {
  const s = verifyState(input.state, stateSecret());
  if (!s || s.purpose !== "linear" || !input.userId || s.user !== input.userId) return { slug: s?.ws ?? null, result: "expired" };
  if (!input.code) return { slug: s.ws, result: "denied" };
  const ws = await getMemberWorkspace(s.ws, input.userId);
  if (!ws) return { slug: s.ws, result: "expired" };
  const actor = toActor(ws, input.userId);
  assertCan(actor.role, "workspace.update");
  const app = await getLinearApp();
  if (!app) return { slug: s.ws, result: "failed" };
  try {
    const tokens = await exchangeCode(app, input.code, linearRedirect(input.origin));
    const me = await linearQuery<{ viewer: { id: string; name: string }; organization: { id: string; name: string; urlKey: string } }>(tokens.accessToken, VIEWER_QUERY);
    const bot = await ensureLinearBot(actor.workspaceId);
    const db = getDb();
    const values = { workspaceId: actor.workspaceId, provider: "linear", installationId: me.organization.id, accountLogin: me.organization.name, botMemberId: bot, secrets: encrypt(JSON.stringify(tokens)), status: "active" as const, lastError: null, connectedBy: actor.userId };
    const [conn] = await db.insert(integrationConnections).values(values).onConflictDoUpdate({ target: [integrationConnections.workspaceId, integrationConnections.provider], set: values }).returning({ id: integrationConnections.id });
    // The person who connected is mapped to their own Linear account straight away.
    await db.insert(memberIdentityLinks).values({ workspaceId: actor.workspaceId, provider: "linear", externalLogin: me.viewer.id, memberId: actor.memberId }).onConflictDoNothing();
    await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.linear.connected", targetType: "integration", targetId: conn.id, metadata: { organization: me.organization.name } });
    await sendLinearEvent("truezehn.linear.backfill", { connectionId: conn.id, kind: "backfill" });
    return { slug: s.ws, result: "connected" };
  } catch (e) {
    console.error("linear connect failed", e instanceof Error ? e.message : e);
    return { slug: s.ws, result: "failed" };
  }
}

export async function linearConnectionFor(actor: Actor) {
  const db = getDb();
  const [conn] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "linear"))).limit(1);
  if (!conn) return null;
  const [runs, links, people] = await Promise.all([
    db.select().from(syncRuns).where(eq(syncRuns.connectionId, conn.id)).orderBy(desc(syncRuns.startedAt)).limit(5),
    db.select({ id: memberIdentityLinks.externalLogin, memberId: memberIdentityLinks.memberId }).from(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, "linear"))),
    seenLinearUsers(actor.workspaceId),
  ]);
  const { secrets: _s, ...safe } = conn;
  return { conn: safe, runs, links, people };
}

export async function linearSyncNow(actor: Actor): Promise<string> {
  assertCan(actor.role, "workspace.update");
  const c = await linearConnectionFor(actor);
  if (!c) throw new ServiceError("Linear isn't connected.");
  const last = c.runs.find((r) => r.kind !== "webhooks");
  if (last && (last.status === "running" || Date.now() - last.startedAt.getTime() < 5 * 60_000)) throw new ServiceError("A sync ran in the last 5 minutes. Completed issues also arrive automatically within about two minutes.");
  await sendLinearEvent("truezehn.linear.backfill", { connectionId: c.conn.id, kind: "manual" });
  return "Sync started. New items appear within a minute or two.";
}

export async function mapLinearUser(actor: Actor, linearUserId: string, memberId: string | null): Promise<number> {
  assertCan(actor.role, "workspace.update");
  const c = await linearConnectionFor(actor);
  if (!c) throw new ServiceError("Linear isn't connected.");
  const db = getDb();
  if (memberId) {
    const [m] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId), eq(workspaceMembers.status, "active"))).limit(1);
    if (!m) throw new ServiceError("Choose someone from this workspace.");
    await db
      .insert(memberIdentityLinks)
      .values({ workspaceId: actor.workspaceId, provider: "linear", externalLogin: linearUserId, memberId })
      .onConflictDoUpdate({ target: [memberIdentityLinks.workspaceId, memberIdentityLinks.provider, memberIdentityLinks.externalLogin], set: { memberId } });
  } else {
    await db.delete(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, "linear"), eq(memberIdentityLinks.externalLogin, linearUserId)));
  }
  const target = memberId ?? c.conn.botMemberId ?? (await ensureLinearBot(actor.workspaceId));
  const moved = await reattributeLinear(actor.workspaceId, linearUserId, target);
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.linear.mapped", targetType: "integration", targetId: c.conn.id, metadata: { linearUserId, memberId } });
  return moved;
}

export async function setLinearTeam(actor: Actor, teamId: string | null): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  if (teamId) {
    const [t] = await db.select({ id: teams.id }).from(teams).where(and(eq(teams.workspaceId, actor.workspaceId), eq(teams.id, teamId))).limit(1);
    if (!t) throw new ServiceError("Choose a team from this workspace.");
  }
  await db.update(integrationConnections).set({ teamId }).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "linear")));
}

/** Disconnect revokes TrueZehn's Linear token and keeps imported history. */
export async function disconnectLinear(actor: Actor): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  const [c] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "linear"))).limit(1);
  if (!c) return;
  if (c.secrets) await revokeToken((JSON.parse(decrypt(c.secrets)) as LinearTokens).accessToken);
  await db.delete(integrationConnections).where(eq(integrationConnections.id, c.id));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.linear.disconnected", targetType: "integration" });
}
