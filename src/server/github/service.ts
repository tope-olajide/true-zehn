import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { integrationApps, integrationConnections, memberIdentityLinks, syncRuns, teams, workspaceMembers, workspaces } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import { getMemberWorkspace, toActor, type Actor } from "@/server/workspaces/service";
import { convertManifest, getGithubApp, getInstallation, installationRepos } from "./api";
import { encrypt, signState, verifyState } from "./crypto";
import { sendGithubEvent } from "./events";
import { buildManifest } from "./normalize";
import { deleteWebhookSecret, saveWebhookSecret } from "./store";
import { ensureBotMember, reattribute, seenLogins } from "./sync";

function stateSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}

export async function githubAppStatus() {
  const [row] = await getDb()
    .select({ appId: integrationApps.appId, slug: integrationApps.slug, name: integrationApps.name, htmlUrl: integrationApps.htmlUrl, createdAt: integrationApps.createdAt })
    .from(integrationApps)
    .where(eq(integrationApps.provider, "github"))
    .limit(1);
  return row ?? null;
}

/** Owner: the form that sends GitHub the app manifest (GitHub creates the app after one click). */
export function manifestForm(ownerId: string, origin: string) {
  const host = new URL(origin).host;
  const name = `TrueZehn ${host.replace(/\.netlify\.app$/, "").slice(0, 20)} ${Math.random().toString(36).slice(2, 6)}`;
  return {
    action: `https://github.com/settings/apps/new?state=${encodeURIComponent(signState({ purpose: "manifest", user: ownerId }, stateSecret()))}`,
    manifest: JSON.stringify(buildManifest(origin, name)),
  };
}

/** Owner: GitHub redirects back with a one-time code; store the credentials encrypted. */
export async function completeManifest(code: string, state: string | null, ownerId: string): Promise<void> {
  const s = verifyState(state, stateSecret());
  if (!s || s.purpose !== "manifest" || s.user !== ownerId) throw new ServiceError("This setup link expired or wasn't started here. Start again from Admin.");
  const app = await convertManifest(code);
  const secrets = encrypt(JSON.stringify({ pem: app.pem, webhookSecret: app.webhook_secret, clientId: app.client_id, clientSecret: app.client_secret }));
  const values = { provider: "github", appId: String(app.id), slug: app.slug, name: app.name, htmlUrl: app.html_url, secrets, createdBy: ownerId, createdAt: new Date() };
  const db = getDb();
  await db.insert(integrationApps).values(values).onConflictDoUpdate({ target: integrationApps.provider, set: values });
  await saveWebhookSecret(app.webhook_secret);
  await audit(db, { actorId: ownerId, action: "integration.github.app_created", targetType: "integration", targetId: String(app.id), metadata: { slug: app.slug } });
}

export async function removeGithubApp(ownerId: string): Promise<void> {
  const db = getDb();
  await db.delete(integrationApps).where(eq(integrationApps.provider, "github"));
  await deleteWebhookSecret();
  await audit(db, { actorId: ownerId, action: "integration.github.app_removed", targetType: "integration" });
}

/** Admin: link to install the app, carrying signed state bound to this workspace and person. */
export async function installUrl(actor: Actor): Promise<string> {
  assertCan(actor.role, "workspace.update");
  const app = await githubAppStatus();
  if (!app) throw new ServiceError("The instance owner hasn't set up the GitHub App yet.");
  const state = signState({ purpose: "install", ws: actor.workspaceSlug, user: actor.userId }, stateSecret(), 1800);
  return `https://github.com/apps/${app.slug}/installations/new?state=${encodeURIComponent(state)}`;
}

/** GitHub redirects here after install. Verifies state, the person's admin role, and the installation. */
export async function completeInstall(installationId: string, state: string | null, userId: string): Promise<string> {
  const s = verifyState(state, stateSecret());
  if (!s || s.purpose !== "install" || s.user !== userId) throw new ServiceError("Start the GitHub connection from your workspace's Integrations page.");
  if (!/^\d{1,12}$/.test(installationId)) throw new ServiceError("GitHub didn't send a valid installation.");
  const ws = await getMemberWorkspace(s.ws, userId);
  if (!ws) throw new ForbiddenError();
  const actor = toActor(ws, userId);
  assertCan(actor.role, "workspace.update");
  const app = await getGithubApp();
  const inst = await getInstallation(installationId);
  if (!app || String(inst.app_id) !== app.appId) throw new ServiceError("That installation belongs to a different GitHub App.");
  const repos = await installationRepos(installationId);
  const bot = await ensureBotMember(actor.workspaceId);
  const db = getDb();
  const values = { workspaceId: actor.workspaceId, provider: "github", installationId, accountLogin: inst.account?.login ?? "unknown", repos, botMemberId: bot, status: "active" as const, lastError: null, connectedBy: userId };
  const [conn] = await db
    .insert(integrationConnections)
    .values(values)
    .onConflictDoUpdate({ target: [integrationConnections.workspaceId, integrationConnections.provider], set: values })
    .returning({ id: integrationConnections.id });
  await audit(db, { workspaceId: actor.workspaceId, actorId: userId, action: "integration.github.connected", targetType: "integration", targetId: conn.id, metadata: { account: values.accountLogin, repos: repos.length } });
  await sendGithubEvent("truezehn.github.backfill", { connectionId: conn.id, kind: "backfill" });
  return ws.slug;
}

export async function connectionFor(actor: Actor) {
  const db = getDb();
  const [conn] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "github"))).limit(1);
  if (!conn) return null;
  const [runs, links, logins] = await Promise.all([
    db.select().from(syncRuns).where(eq(syncRuns.connectionId, conn.id)).orderBy(desc(syncRuns.startedAt)).limit(5),
    db.select({ login: memberIdentityLinks.externalLogin, memberId: memberIdentityLinks.memberId }).from(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, "github"))),
    seenLogins(actor.workspaceId),
  ]);
  return { conn, runs, links, logins };
}

const SYNC_COOLDOWN_MS = 5 * 60_000;

export async function syncNow(actor: Actor): Promise<string> {
  assertCan(actor.role, "workspace.update");
  const c = await connectionFor(actor);
  if (!c) throw new ServiceError("GitHub isn't connected.");
  const last = c.runs[0];
  if (last && (last.status === "running" || Date.now() - last.startedAt.getTime() < SYNC_COOLDOWN_MS) && last.kind !== "webhooks") {
    throw new ServiceError("A sync ran in the last 5 minutes. New work also arrives automatically within about two minutes.");
  }
  await sendGithubEvent("truezehn.github.backfill", { connectionId: c.conn.id, kind: "manual" });
  return "Sync started. New items appear within a minute or two.";
}

/** Member mapping: links a GitHub login to a member and moves their existing GitHub activity. */
export async function mapLogin(actor: Actor, login: string, memberId: string | null): Promise<number> {
  assertCan(actor.role, "workspace.update");
  const c = await connectionFor(actor);
  if (!c) throw new ServiceError("GitHub isn't connected.");
  const db = getDb();
  if (memberId) {
    const [m] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId), eq(workspaceMembers.status, "active"))).limit(1);
    if (!m) throw new ServiceError("Choose someone from this workspace.");
    await db
      .insert(memberIdentityLinks)
      .values({ workspaceId: actor.workspaceId, provider: "github", externalLogin: login, memberId })
      .onConflictDoUpdate({ target: [memberIdentityLinks.workspaceId, memberIdentityLinks.provider, memberIdentityLinks.externalLogin], set: { memberId } });
  } else {
    await db.delete(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, "github"), eq(memberIdentityLinks.externalLogin, login)));
  }
  const target = memberId ?? c.conn.botMemberId ?? (await ensureBotMember(actor.workspaceId));
  const moved = await reattribute(actor.workspaceId, login, target);
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.github.mapped", targetType: "integration", targetId: c.conn.id, metadata: { login, memberId } });
  return moved;
}

export async function setConnectionTeam(actor: Actor, teamId: string | null): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  if (teamId) {
    const [t] = await db.select({ id: teams.id }).from(teams).where(and(eq(teams.workspaceId, actor.workspaceId), eq(teams.id, teamId))).limit(1);
    if (!t) throw new ServiceError("Choose a team from this workspace.");
  }
  await db.update(integrationConnections).set({ teamId }).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "github")));
}

/** Disconnect keeps the activity already imported (it's history) and stops new imports. */
export async function disconnect(actor: Actor): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  await db.delete(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "github")));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.github.disconnected", targetType: "integration" });
}

export async function workspaceName(id: string) {
  const [w] = await getDb().select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, id)).limit(1);
  return w?.name ?? "";
}
