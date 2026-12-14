import "server-only";
import { and, desc, eq, like } from "drizzle-orm";
import { audit } from "@/server/audit";
import { assertCan, ForbiddenError } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { integrationApps, integrationConnections, leavePeriods, memberIdentityLinks, syncRuns, teams, workspaceMembers } from "@/server/db/schema";
import { ServiceError } from "@/server/errors";
import { encrypt, signState, verifyState } from "@/server/github/crypto";
import { recapSnapshot } from "@/server/recaps/service";
import { getMemberWorkspace, toActor, type Actor } from "@/server/workspaces/service";
import { ensureBot, reattribute, seenUsers, sendConnectorEvent, tokenFor } from "./engine";
import { createNotionPage, NOTION_TOKEN_KEY, notionParents, recapBlocks } from "./notion";
import { appCreds, authorizeUrl, exchangeCode } from "./oauth";
import { APPS, connectionKey, PROVIDERS } from "./registry";
import { connectionSecret, saveAppWebhookSecret, saveConnectionSecret } from "./store";
import type { AppId, ProviderDef, ProviderId } from "./types";

/** Calendars are personal (any member with write access, for themselves); the rest need a workspace admin. */
function canManage(actor: Actor, def: ProviderDef) {
  assertCan(actor.role, def.personal ? "content.write" : "workspace.update");
}

/**
 * Generic connectors (Task 30): the instance owner registers one OAuth app per vendor; workspace
 * admins connect; history imports in the background; webhooks (where the vendor offers them) keep
 * it current. Read-only except the explicit Notion recap export.
 */

function stateSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}

/** Atlassian allows one callback URL per app, so Confluence comes back on Jira's; the signed state says which. */
const CALLBACK_AS: Partial<Record<ProviderId, ProviderId>> = { confluence: "jira" };
export const callbackPath = (provider: ProviderId): ProviderId => CALLBACK_AS[provider] ?? provider;
export const connectorRedirect = (origin: string, provider: ProviderId) => `${origin}/api/integrations/connect/${callbackPath(provider)}/callback`;
export const connectorWebhook = (origin: string, provider: ProviderId) => `${origin}/api/webhooks/connect/${provider}`;

export async function connectorApps(): Promise<Partial<Record<AppId, { clientId: string; createdAt: Date }>>> {
  const rows = await getDb().select({ provider: integrationApps.provider, appId: integrationApps.appId, createdAt: integrationApps.createdAt }).from(integrationApps).where(like(integrationApps.provider, "connector:%"));
  return Object.fromEntries(rows.map((r) => [r.provider.slice(10), { clientId: r.appId, createdAt: r.createdAt }]));
}

export async function setupConnectorApp(ownerId: string, app: AppId, input: { clientId: string; clientSecret: string; webhookSecret: string | null }): Promise<void> {
  const clientId = input.clientId.trim();
  const clientSecret = input.clientSecret.trim();
  if (!/^[A-Za-z0-9_.:-]{8,200}$/.test(clientId)) throw new ServiceError("Paste the Client ID from the provider's developer console.", "clientId");
  const secretOptional = APPS[app].providers.every((pid) => PROVIDERS[pid].setup.secretOptional);
  if (!(secretOptional && !clientSecret) && !/^[A-Za-z0-9_.:~+/=-]{8,300}$/.test(clientSecret)) throw new ServiceError("Paste the Client Secret from the same page.", "clientSecret");
  const values = { provider: `connector:${app}`, appId: clientId, slug: app, name: `TrueZehn for ${APPS[app].label}`, htmlUrl: PROVIDERS[APPS[app].providers[0]].setup.consoleUrl, secrets: encrypt(JSON.stringify({ clientSecret, webhookSecret: input.webhookSecret?.trim() || null })), createdBy: ownerId, createdAt: new Date() };
  const db = getDb();
  await db.insert(integrationApps).values(values).onConflictDoUpdate({ target: integrationApps.provider, set: values });
  // Atlassian signs OAuth-app webhooks with the client secret: the webhook path reads it from Blobs.
  if (app === "atlassian") await saveAppWebhookSecret(app, clientSecret);
  await audit(db, { actorId: ownerId, action: `instance.${app}.configured`, targetType: "instance", targetId: "1" });
}

export async function removeConnectorApp(ownerId: string, app: AppId): Promise<void> {
  const db = getDb();
  await db.delete(integrationApps).where(eq(integrationApps.provider, `connector:${app}`));
  await saveAppWebhookSecret(app, null);
  if (app === "notion") await saveConnectionSecret(NOTION_TOKEN_KEY, null);
  await audit(db, { actorId: ownerId, action: `instance.${app}.removed`, targetType: "instance", targetId: "1" });
}

/** The verification token Notion posted to the webhook URL, for the owner to paste back into Notion. */
export const notionVerificationToken = () => connectionSecret(NOTION_TOKEN_KEY);
export const clearNotionVerificationToken = () => saveConnectionSecret(NOTION_TOKEN_KEY, null);

export async function connectUrl(actor: Actor, provider: ProviderId, origin: string): Promise<string> {
  const def = PROVIDERS[provider];
  canManage(actor, def);
  if (!def.oauth || !def.app) throw new ServiceError(`${def.label} connects with a token. Paste it on the card.`);
  const creds = await appCreds(def.app);
  if (!creds) throw new ServiceError(`The instance owner hasn't set up the ${APPS[def.app].label} app yet.`);
  const state = signState({ purpose: `connect:${provider}`, ws: actor.workspaceSlug, user: actor.userId }, stateSecret(), 1800);
  return authorizeUrl(def, creds.clientId, connectorRedirect(origin, provider), state);
}

export async function completeConnect(input: { provider: ProviderId; state: string | null; code: string | null; origin: string; userId: string | null }): Promise<{ slug: string | null; provider: ProviderId; result: "connected" | "expired" | "denied" | "failed" }> {
  const s = verifyState(input.state, stateSecret());
  const stated = s?.purpose.startsWith("connect:") ? (s.purpose.slice(8) as ProviderId) : null;
  const provider = stated && stated in PROVIDERS && callbackPath(stated) === input.provider ? stated : input.provider;
  const r = await finishConnect({ ...input, provider }, s);
  return { ...r, provider };
}

async function finishConnect(input: { provider: ProviderId; code: string | null; origin: string; userId: string | null }, s: ReturnType<typeof verifyState>): Promise<{ slug: string | null; result: "connected" | "expired" | "denied" | "failed" }> {
  if (!s || s.purpose !== `connect:${input.provider}` || !input.userId || s.user !== input.userId) return { slug: s?.ws ?? null, result: "expired" };
  if (!input.code) return { slug: s.ws, result: "denied" };
  const ws = await getMemberWorkspace(s.ws, input.userId);
  if (!ws) return { slug: s.ws, result: "expired" };
  const actor = toActor(ws, input.userId);
  const def = PROVIDERS[input.provider];
  canManage(actor, def);
  const creds = def.app ? await appCreds(def.app) : null;
  if (!creds) return { slug: s.ws, result: "failed" };
  try {
    const { tokens, raw } = await exchangeCode(def, creds, input.code, connectorRedirect(input.origin, input.provider));
    await saveConnection(actor, def, tokens, await def.account(tokens, raw), input.origin, {});
    return { slug: s.ws, result: "connected" };
  } catch (e) {
    console.error(`${input.provider} connect failed`, e instanceof Error ? e.message : e);
    return { slug: s.ws, result: "failed" };
  }
}

/** Token connectors (Shortcut, monday.com, Bugsnag, Trello): the token is checked by reading the account. */
export async function connectWithToken(actor: Actor, provider: ProviderId, token: string, origin: string): Promise<string> {
  const def = PROVIDERS[provider];
  canManage(actor, def);
  if (!def.token) throw new ServiceError(`${def.label} connects with its own sign-in.`);
  const t = token.trim();
  if (!/^[A-Za-z0-9_.:=+/-]{16,500}$/.test(t)) throw new ServiceError("Paste the whole token.", "token");
  const extra: Record<string, string> = {};
  if (def.app) {
    const creds = await appCreds(def.app);
    if (!creds) throw new ServiceError(`The instance owner hasn't set up the ${APPS[def.app].label} key yet.`);
    extra.key = creds.clientId;
  }
  const tokens = { accessToken: t, refreshToken: null, expiresAt: null };
  let account;
  try {
    account = await def.account(tokens, {}, extra);
  } catch {
    throw new ServiceError(`${def.label} didn't accept that token. Check it and try again.`, "token");
  }
  await saveConnection(actor, def, tokens, account, origin, extra);
  return account.accountName;
}

async function saveConnection(actor: Actor, def: ProviderDef, tokens: { accessToken: string; refreshToken: string | null; expiresAt: number | null }, account: { accountId: string; accountName: string; viewerId: string | null; extra?: Record<string, string> }, origin: string, extraIn: Record<string, string>) {
  {
    const db = getDb();
    const key = connectionKey(def, actor.memberId);
    const bot = def.personal ? null : await ensureBot(actor.workspaceId, def.label);
    const [prev] = await db.select({ config: integrationConnections.config }).from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, key))).limit(1);
    const values = {
      workspaceId: actor.workspaceId,
      provider: key,
      installationId: account.accountId,
      accountLogin: account.accountName,
      botMemberId: bot,
      secrets: encrypt(JSON.stringify(tokens)),
      config: { ...(prev?.config ?? {}), connector: { ...(prev?.config.connector ?? {}), extra: { ...(account.extra ?? {}), ...extraIn } } },
      status: "active" as const,
      lastError: null,
      connectedBy: actor.userId,
    };
    const [conn] = await db.insert(integrationConnections).values(values).onConflictDoUpdate({ target: [integrationConnections.workspaceId, integrationConnections.provider], set: values }).returning({ id: integrationConnections.id });
    if (account.viewerId && !def.personal) await db.insert(memberIdentityLinks).values({ workspaceId: actor.workspaceId, provider: def.id, externalLogin: account.viewerId, memberId: actor.memberId }).onConflictDoNothing();
    await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: `integration.${def.id}.connected`, targetType: "integration", targetId: conn.id, metadata: { account: account.accountName } });
    await sendConnectorEvent("truezehn.connector.backfill", { provider: def.id, connectionId: conn.id, kind: "backfill", origin });
  }
}

export async function connectorView(actor: Actor, provider: ProviderId) {
  const db = getDb();
  const [conn] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, connectionKey(PROVIDERS[provider], actor.memberId)))).limit(1);
  if (!conn) return null;
  const [runs, links, people] = await Promise.all([
    db.select().from(syncRuns).where(eq(syncRuns.connectionId, conn.id)).orderBy(desc(syncRuns.startedAt)).limit(5),
    db.select({ id: memberIdentityLinks.externalLogin, memberId: memberIdentityLinks.memberId }).from(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, provider))),
    seenUsers(actor.workspaceId, provider),
  ]);
  const { secrets: _s, ...safe } = conn;
  const cfg = conn.config.connector ?? {};
  return { conn: safe, runs, links, people, webhooks: Array.isArray(cfg.webhookIds) ? (cfg.webhookIds as unknown[]).length : 0, exportParent: typeof cfg.exportParent === "string" ? { id: cfg.exportParent, title: String(cfg.exportParentTitle ?? "") } : null };
}

async function connRow(actor: Actor, provider: ProviderId) {
  const [c] = await getDb().select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, connectionKey(PROVIDERS[provider], actor.memberId)))).limit(1);
  if (!c) throw new ServiceError(`${PROVIDERS[provider].label} isn't connected.`);
  return c;
}

export async function connectorSyncNow(actor: Actor, provider: ProviderId, origin: string): Promise<string> {
  canManage(actor, PROVIDERS[provider]);
  const v = await connectorView(actor, provider);
  if (!v) throw new ServiceError(`${PROVIDERS[provider].label} isn't connected.`);
  const last = v.runs.find((r) => r.kind !== "webhooks");
  if (last && (last.status === "running" || Date.now() - last.startedAt.getTime() < 5 * 60_000)) throw new ServiceError("A sync ran in the last 5 minutes. Try again shortly.");
  // Sync now also registers webhooks if the first attempt couldn't.
  await sendConnectorEvent("truezehn.connector.backfill", { provider, connectionId: v.conn.id, kind: "manual", origin: v.webhooks ? undefined : origin });
  return "Sync started. New items appear within a minute or two.";
}

export async function mapConnectorUser(actor: Actor, provider: ProviderId, extUserId: string, memberId: string | null): Promise<number> {
  assertCan(actor.role, "workspace.update");
  const c = await connRow(actor, provider);
  const db = getDb();
  const key = and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, provider), eq(memberIdentityLinks.externalLogin, extUserId));
  if (memberId) {
    const [m] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, actor.workspaceId), eq(workspaceMembers.id, memberId), eq(workspaceMembers.status, "active"))).limit(1);
    if (!m) throw new ServiceError("Choose someone from this workspace.");
    await db.insert(memberIdentityLinks).values({ workspaceId: actor.workspaceId, provider, externalLogin: extUserId, memberId }).onConflictDoUpdate({ target: [memberIdentityLinks.workspaceId, memberIdentityLinks.provider, memberIdentityLinks.externalLogin], set: { memberId } });
  } else await db.delete(memberIdentityLinks).where(key);
  const moved = await reattribute(actor.workspaceId, provider, extUserId, memberId ?? c.botMemberId ?? (await ensureBot(actor.workspaceId, PROVIDERS[provider].label)));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: `integration.${provider}.mapped`, targetType: "integration", targetId: c.id, metadata: { extUserId, memberId } });
  return moved;
}

export async function setConnectorTeam(actor: Actor, provider: ProviderId, teamId: string | null): Promise<void> {
  assertCan(actor.role, "workspace.update");
  if (PROVIDERS[provider].personal) throw new ServiceError("Calendars don't have a team.");
  if (teamId) {
    const [t] = await getDb().select({ id: teams.id }).from(teams).where(and(eq(teams.workspaceId, actor.workspaceId), eq(teams.id, teamId))).limit(1);
    if (!t) throw new ServiceError("Choose a team from this workspace.");
  }
  await getDb().update(integrationConnections).set({ teamId }).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, provider)));
}

/** Disconnect removes TrueZehn's tokens; imported history stays. Revoke the app in the vendor too. */
export async function disconnectConnector(actor: Actor, provider: ProviderId): Promise<void> {
  const def = PROVIDERS[provider];
  canManage(actor, def);
  const db = getDb();
  await db.delete(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, connectionKey(def, actor.memberId))));
  // A disconnected calendar stops counting as time off; leave typed by hand stays.
  if (def.personal) await db.delete(leavePeriods).where(and(eq(leavePeriods.memberId, actor.memberId), eq(leavePeriods.source, def.id)));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: `integration.${provider}.disconnected`, targetType: "integration" });
}

// Notion export (FR-062) ----------------------------------------------------------------------------

export async function notionExportParents(actor: Actor): Promise<{ id: string; title: string }[]> {
  const c = await connRow(actor, "notion");
  return notionParents(await tokenFor(c, PROVIDERS.notion));
}

export async function setNotionExportParent(actor: Actor, parentId: string): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const c = await connRow(actor, "notion");
  const parents = await notionParents(await tokenFor(c, PROVIDERS.notion));
  const p = parents.find((x) => x.id === parentId);
  if (!p) throw new ServiceError("Choose a page shared with TrueZehn in Notion.");
  await getDb().update(integrationConnections).set({ config: { ...c.config, connector: { ...(c.config.connector ?? {}), exportParent: p.id, exportParentTitle: p.title } } }).where(eq(integrationConnections.id, c.id));
}

export async function notionExportReady(actor: Actor): Promise<boolean> {
  const [c] = await getDb().select({ config: integrationConnections.config }).from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "notion"), eq(integrationConnections.status, "active"))).limit(1);
  return typeof c?.config.connector?.exportParent === "string";
}

/** Creates a Notion page with the recap (owner only): the same numbers as the page, PDF and Markdown. */
export async function exportRecapToNotion(actor: Actor, recapId: string): Promise<string> {
  assertCan(actor.role, "content.write");
  const { snapshot, isOwner } = await recapSnapshot(actor, recapId);
  if (!isOwner) throw new ForbiddenError("Only the person who made this recap can export it.");
  const c = await connRow(actor, "notion");
  const parent = c.config.connector?.exportParent;
  if (typeof parent !== "string") throw new ServiceError("A workspace admin needs to pick the Notion page recaps go under (Integrations → Notion).");
  const url = await createNotionPage(await tokenFor(c, PROVIDERS.notion), parent, snapshot.title, recapBlocks(snapshot));
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "recap.exported.notion", targetType: "recap", targetId: recapId });
  return url;
}
