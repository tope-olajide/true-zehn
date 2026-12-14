import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, gte, inArray, isNull } from "drizzle-orm";
import { audit } from "@/server/audit";
import { normalizeUsername } from "@/server/auth/rules";
import { assertCan } from "@/server/authz/policy";
import { getDb } from "@/server/db";
import { channelLinks, channelPosts, emailCodes, integrationConnections, memberIdentityLinks, notificationDeliveries, notifications, passwordResetLinks, user, workspaceMembers } from "@/server/db/schema";
import type { ChannelEvents } from "@/server/db/schema/integrations";
import { ServiceError } from "@/server/errors";
import { decrypt, encrypt, signState, verifyState } from "@/server/github/crypto";
import { hashToken, newToken } from "@/server/security/tokens";
import type { Actor } from "@/server/workspaces/service";
import { actorFor } from "@/server/workspaces/context";
import { emailConfig, removeEmailConfig, removeSlackApp, saveEmailConfig, saveSlackApp, slackApp, SLACK_SCOPES } from "./config";
import { deliverNotification, deliverPost, sendChannelTest, sendTest, siteUrl, type External } from "./deliver";
import { emailMessage, teamsMessage } from "./messages";
import { isSlackWebhookUrl, postTeams, sendResend, slackApi, slackOAuthAccess } from "./providers";
import { classify, describe } from "./retry";
import { isEmail, normalizeCode, parseSender, resendApiKey, slackMemberId, teamsWebhookUrl } from "./validate";

function stateSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}

// ---------------------------------------------------------------------------------------------
// Instance owner: email (Resend) and the Slack app

export async function setupEmail(ownerId: string, input: { apiKey: string; from: string }): Promise<void> {
  const key = resendApiKey(input.apiKey);
  if (!key.ok) throw new ServiceError(key.error, "apiKey");
  const from = parseSender(input.from);
  if (!from.ok) throw new ServiceError(from.error, "from");
  await saveEmailConfig({ apiKey: key.value, from: from.value.formatted }, ownerId);
  await audit(getDb(), { actorId: ownerId, action: "instance.email.configured", targetType: "instance", targetId: "1", metadata: { from: from.value.formatted } });
}

export async function testEmail(to: string): Promise<{ ok: boolean; message: string }> {
  if (!isEmail(to)) return { ok: false, message: "Enter an email address to send the test to." };
  const cfg = await emailConfig();
  if (!cfg) return { ok: false, message: "Save the email settings first." };
  const r = await sendResend(cfg, to, emailMessage({ title: "TrueZehn email works", body: "This instance can now send notifications, invites and password reset links by email.", url: `${siteUrl()}/admin` }), `tz-admin-test-${Date.now()}`);
  const outcome = classify("email", r.status, r.error);
  if (outcome === "ok") return { ok: true, message: `Test email sent to ${to}.` };
  if (r.status === 403) return { ok: false, message: `Resend refused: ${r.error ?? "forbidden"}. Check the sending domain is verified in Resend.` };
  return { ok: false, message: describe("email", outcome, r.status, r.error) ?? "Not sent." };
}

export async function teardownEmail(ownerId: string): Promise<void> {
  await removeEmailConfig();
  await audit(getDb(), { actorId: ownerId, action: "instance.email.removed", targetType: "instance", targetId: "1" });
}

export async function setupSlackApp(ownerId: string, input: { clientId: string; clientSecret: string; appId: string | null; signingSecret: string }): Promise<void> {
  if (!/^\d{6,20}\.\d{6,20}$/.test(input.clientId.trim())) throw new ServiceError("The Client ID looks like 1234567890.1234567890 (Basic Information → App Credentials).", "clientId");
  if (!/^[a-f0-9]{32}$/i.test(input.clientSecret.trim())) throw new ServiceError("The Client Secret is 32 letters and numbers (click Show next to it in Slack).", "clientSecret");
  const appId = input.appId?.trim().toUpperCase() || null;
  if (appId && !/^A[A-Z0-9]{6,15}$/.test(appId)) throw new ServiceError("The App ID starts with A, like A07ABCDEF12.", "appId");
  if (!/^[a-f0-9]{32}$/i.test(input.signingSecret.trim())) throw new ServiceError("The Signing Secret is 32 letters and numbers, just below the Client Secret (it checks /truezehn commands really come from Slack).", "signingSecret");
  await saveSlackApp({ clientId: input.clientId.trim(), clientSecret: input.clientSecret.trim(), appId, signingSecret: input.signingSecret.trim() }, ownerId);
  await audit(getDb(), { actorId: ownerId, action: "instance.slack.configured", targetType: "instance", targetId: "1" });
}

export async function teardownSlackApp(ownerId: string): Promise<void> {
  await removeSlackApp();
  await audit(getDb(), { actorId: ownerId, action: "instance.slack.removed", targetType: "instance", targetId: "1" });
}

// ---------------------------------------------------------------------------------------------
// Workspace admins: shared Slack and Teams channels

export type ChannelConnectionView = { provider: "slack" | "teams"; account: string; channel: string | null; status: "active" | "error"; lastError: string | null; events: ChannelEvents; createdAt: Date };

export async function workspaceChannelViews(actor: Actor): Promise<ChannelConnectionView[]> {
  const rows = await getDb()
    .select()
    .from(integrationConnections)
    .where(and(eq(integrationConnections.workspaceId, actor.workspaceId), inArray(integrationConnections.provider, ["slack", "teams"])));
  return rows.map((r) => ({
    provider: r.provider as "slack" | "teams",
    account: r.accountLogin,
    channel: r.config.channel ?? null,
    status: r.status,
    lastError: r.lastError,
    events: r.config.events ?? { decisions: true, shipped: false },
    createdAt: r.createdAt,
  }));
}

export async function slackInstallUrl(actor: Actor, origin: string): Promise<string> {
  assertCan(actor.role, "workspace.update");
  const app = await slackApp();
  if (!app) throw new ServiceError("The instance owner hasn't set up the Slack app yet.");
  const state = signState({ purpose: "slack", ws: actor.workspaceSlug, user: actor.userId }, stateSecret(), 1800);
  const q = new URLSearchParams({ client_id: app.clientId, scope: SLACK_SCOPES.join(","), redirect_uri: `${origin}/api/integrations/slack/callback`, state });
  return `https://slack.com/oauth/v2/authorize?${q}`;
}

/** OAuth callback: the signed state binds the install to the admin who started it. */
export async function completeSlackInstall(input: { state: string | null; code: string | null; origin: string; userId: string | null }): Promise<{ slug: string | null; result: "connected" | "expired" | "denied" | "failed" }> {
  const s = verifyState(input.state, stateSecret());
  if (!s || s.purpose !== "slack" || !input.userId || s.user !== input.userId) return { slug: s?.ws ?? null, result: "expired" };
  if (!input.code) return { slug: s.ws, result: "denied" };
  const actor = await actorFor(s.ws);
  if (!actor || actor.userId !== input.userId) return { slug: s.ws, result: "expired" };
  assertCan(actor.role, "workspace.update");
  const app = await slackApp();
  if (!app) return { slug: s.ws, result: "failed" };
  const r = await slackOAuthAccess(app.clientId, app.clientSecret, input.code, `${input.origin}/api/integrations/slack/callback`);
  const d = r.data as { access_token?: string; team?: { id?: string; name?: string }; incoming_webhook?: { channel?: string; url?: string } } | undefined;
  if (r.error || !d?.access_token || !d.team?.id || !isSlackWebhookUrl(d.incoming_webhook?.url)) {
    console.error("slack oauth failed", r.error);
    return { slug: s.ws, result: "failed" };
  }
  const values = {
    workspaceId: actor.workspaceId,
    provider: "slack",
    installationId: d.team.id,
    accountLogin: d.team.name ?? "Slack",
    secrets: encrypt(JSON.stringify({ botToken: d.access_token, webhookUrl: d.incoming_webhook!.url })),
    config: { channel: d.incoming_webhook?.channel, events: { decisions: true, shipped: false } },
    status: "active" as const,
    lastError: null,
    connectedBy: actor.userId,
    createdAt: new Date(),
  };
  const db = getDb();
  const [prev] = await db.select({ team: integrationConnections.installationId }).from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "slack"))).limit(1);
  await db.insert(integrationConnections).values(values).onConflictDoUpdate({ target: [integrationConnections.workspaceId, integrationConnections.provider], set: values });
  const slackLinks = and(eq(channelLinks.workspaceId, actor.workspaceId), eq(channelLinks.provider, "slack"));
  // A different Slack workspace means old member IDs no longer apply; the same one reconnects them.
  if (prev && prev.team !== d.team.id) await db.delete(channelLinks).where(slackLinks);
  else await db.update(channelLinks).set({ status: "active", lastError: null, failures: 0 }).where(slackLinks);
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.slack.connected", targetType: "integration", targetId: d.team.id, metadata: { team: d.team.name, channel: d.incoming_webhook?.channel } });
  return { slug: s.ws, result: "connected" };
}

export async function connectTeamsChannel(actor: Actor, input: { url: string; channel: string }): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const url = teamsWebhookUrl(input.url);
  if (!url.ok) throw new ServiceError(url.error, "url");
  const channel = input.channel.trim().slice(0, 80) || "Teams channel";
  const r = await postTeams(url.value, teamsMessage({ title: "TrueZehn is connected", body: "Workspace updates you choose will be posted here.", url: `${siteUrl()}/w/${actor.workspaceSlug}/activity` }));
  const outcome = classify("teams", r.status, r.error);
  if (outcome !== "ok") throw new ServiceError(`Teams didn't accept the test message. ${describe("teams", outcome, r.status, r.error) ?? ""}`.trim(), "url");
  const values = {
    workspaceId: actor.workspaceId,
    provider: "teams",
    installationId: "workflow",
    accountLogin: channel,
    secrets: encrypt(JSON.stringify({ url: url.value })),
    config: { channel, events: { decisions: true, shipped: false } },
    status: "active" as const,
    lastError: null,
    connectedBy: actor.userId,
    createdAt: new Date(),
  };
  await getDb().insert(integrationConnections).values(values).onConflictDoUpdate({ target: [integrationConnections.workspaceId, integrationConnections.provider], set: values });
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "integration.teams.connected", targetType: "integration", targetId: "teams", metadata: { channel } });
}

export async function setChannelEvents(actor: Actor, provider: "slack" | "teams", events: ChannelEvents): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  const [c] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, provider))).limit(1);
  if (!c) throw new ServiceError("Not connected.");
  await db.update(integrationConnections).set({ config: { ...c.config, events } }).where(eq(integrationConnections.id, c.id));
}

export async function disconnectChannel(actor: Actor, provider: "slack" | "teams"): Promise<void> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  const [c] = await db.select().from(integrationConnections).where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, provider))).limit(1);
  if (!c) return;
  if (provider === "slack" && c.secrets) {
    // Best effort: revoke the bot token so it can't be used again.
    await slackApi((JSON.parse(decrypt(c.secrets)) as { botToken: string }).botToken, "auth.revoke", {}).catch(() => null);
  }
  await db.delete(integrationConnections).where(eq(integrationConnections.id, c.id));
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: `integration.${provider}.disconnected`, targetType: "integration", targetId: provider });
}

export async function testWorkspaceChannel(actor: Actor, provider: "slack" | "teams") {
  assertCan(actor.role, "workspace.update");
  return sendChannelTest(actor.workspaceId, provider, actor.workspaceSlug);
}

// ---------------------------------------------------------------------------------------------
// Everyone: their own Slack DM and Teams chat

export type MyChannelLink = { provider: "slack" | "teams"; label: string; status: "active" | "error"; lastError: string | null; lastSuccessAt: Date | null };

export async function myChannelLinks(actor: Actor): Promise<MyChannelLink[]> {
  return getDb()
    .select({ provider: channelLinks.provider, label: channelLinks.label, status: channelLinks.status, lastError: channelLinks.lastError, lastSuccessAt: channelLinks.lastSuccessAt })
    .from(channelLinks)
    .where(eq(channelLinks.memberId, actor.memberId));
}

async function upsertLink(actor: Actor, provider: "slack" | "teams", target: string, label: string) {
  const values = { workspaceId: actor.workspaceId, memberId: actor.memberId, provider, target: encrypt(target), label, status: "active" as const, failures: 0, lastError: null, lastSuccessAt: null, createdAt: new Date() };
  await getDb().insert(channelLinks).values(values).onConflictDoUpdate({ target: [channelLinks.memberId, channelLinks.provider], set: values });
}

export async function linkMyTeams(actor: Actor, rawUrl: string): Promise<void> {
  const url = teamsWebhookUrl(rawUrl);
  if (!url.ok) throw new ServiceError(url.error, "url");
  const r = await postTeams(url.value, teamsMessage({ title: "TrueZehn can reach you here", body: "Notifications you route to Microsoft Teams will arrive in this chat.", url: `${siteUrl()}/w/${actor.workspaceSlug}/settings/notifications` }));
  const outcome = classify("teams", r.status, r.error);
  if (outcome !== "ok") throw new ServiceError(`Teams didn't accept the test message. ${describe("teams", outcome, r.status, r.error) ?? ""}`.trim(), "url");
  await upsertLink(actor, "teams", url.value, "Teams chat (workflow)");
}

export async function linkMySlack(actor: Actor, rawId: string): Promise<string> {
  const id = slackMemberId(rawId);
  if (!id.ok) throw new ServiceError(id.error, "slackId");
  const [c] = await getDb()
    .select()
    .from(integrationConnections)
    .where(and(eq(integrationConnections.workspaceId, actor.workspaceId), eq(integrationConnections.provider, "slack"), eq(integrationConnections.status, "active")))
    .limit(1);
  if (!c?.secrets) throw new ServiceError("Slack isn't connected to this workspace yet. Ask a workspace admin.");
  const token = (JSON.parse(decrypt(c.secrets)) as { botToken: string }).botToken;
  const r = await slackApi(token, "users.info", { user: id.value });
  const u = r.data?.user as { deleted?: boolean; is_bot?: boolean; team_id?: string; real_name?: string; profile?: { display_name?: string; real_name?: string } } | undefined;
  if (r.error || !u) throw new ServiceError(r.error === "user_not_found" ? "Slack doesn't know that member ID in the connected Slack workspace." : "Slack didn't answer. Try again in a minute.", "slackId");
  if (u.deleted || u.is_bot) throw new ServiceError("That Slack account is deactivated or a bot.", "slackId");
  if (u.team_id && u.team_id !== c.installationId) throw new ServiceError("That member ID belongs to a different Slack workspace.", "slackId");
  const name = u.profile?.display_name || u.profile?.real_name || u.real_name || id.value;
  await upsertLink(actor, "slack", id.value, `@${name.slice(0, 60)} in ${c.accountLogin}`);
  // Reverse lookup for /truezehn: Slack team and member ID to this person (one Slack account per member).
  const db = getDb();
  await db.delete(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, "slack"), eq(memberIdentityLinks.memberId, actor.memberId)));
  await db
    .insert(memberIdentityLinks)
    .values({ workspaceId: actor.workspaceId, provider: "slack", externalLogin: `${c.installationId}:${id.value}`, memberId: actor.memberId })
    .onConflictDoUpdate({ target: [memberIdentityLinks.workspaceId, memberIdentityLinks.provider, memberIdentityLinks.externalLogin], set: { memberId: actor.memberId } });
  return name;
}

export async function unlinkMine(actor: Actor, provider: "slack" | "teams"): Promise<void> {
  await getDb().delete(channelLinks).where(and(eq(channelLinks.memberId, actor.memberId), eq(channelLinks.provider, provider)));
  if (provider === "slack") await getDb().delete(memberIdentityLinks).where(and(eq(memberIdentityLinks.workspaceId, actor.workspaceId), eq(memberIdentityLinks.provider, "slack"), eq(memberIdentityLinks.memberId, actor.memberId)));
}

export async function testMine(actor: Actor, channel: External) {
  return sendTest(channel, { userId: actor.userId, memberId: actor.memberId, workspaceId: actor.workspaceId, slug: actor.workspaceSlug });
}

// ---------------------------------------------------------------------------------------------
// Email ownership codes (FR-092)

const CODE_MINUTES = 15;
const CODE_TRIES = 5;

function codeHash(userId: string, email: string, code: string): string {
  return createHash("sha256").update(`${userId}:${email}:${code}`).digest("hex");
}

export async function emailStatus(userId: string): Promise<{ configured: boolean; email: string | null; verified: boolean; pending: boolean }> {
  const db = getDb();
  const [[u], [c], cfg] = await Promise.all([
    db.select({ email: user.email, verified: user.emailVerified, placeholder: user.emailIsPlaceholder }).from(user).where(eq(user.id, userId)).limit(1),
    db.select({ email: emailCodes.email, expiresAt: emailCodes.expiresAt }).from(emailCodes).where(eq(emailCodes.userId, userId)).limit(1),
    emailConfig(),
  ]);
  const email = u && !u.placeholder ? u.email : null;
  return { configured: Boolean(cfg), email, verified: Boolean(email && u?.verified), pending: Boolean(c && email && c.email === email && c.expiresAt > new Date()) };
}

export async function sendEmailCode(userId: string): Promise<string> {
  const db = getDb();
  const cfg = await emailConfig();
  if (!cfg) throw new ServiceError("Email isn't set up on this instance yet.");
  const [u] = await db.select({ email: user.email, verified: user.emailVerified, placeholder: user.emailIsPlaceholder }).from(user).where(eq(user.id, userId)).limit(1);
  if (!u || u.placeholder) throw new ServiceError("Add your email in Profile first.");
  if (u.verified) throw new ServiceError("Your email is already verified.");
  const [prev] = await db.select({ sentAt: emailCodes.sentAt }).from(emailCodes).where(eq(emailCodes.userId, userId)).limit(1);
  if (prev && Date.now() - prev.sentAt.getTime() < 60_000) throw new ServiceError("A code was sent less than a minute ago. Check your inbox (and spam).");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const values = { userId, email: u.email, codeHash: codeHash(userId, u.email, code), attempts: 0, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), sentAt: new Date() };
  await db.insert(emailCodes).values(values).onConflictDoUpdate({ target: emailCodes.userId, set: values });
  const r = await sendResend(
    cfg,
    u.email,
    emailMessage({ title: `Your TrueZehn code: ${code}`, body: `Enter this code in TrueZehn to confirm this is your email. It expires in ${CODE_MINUTES} minutes. If you didn't ask for it, ignore this email.`, url: `${siteUrl()}/account`, action: "Open Account" }),
    `tz-code-${userId}-${values.sentAt.getTime()}`,
  );
  if (classify("email", r.status, r.error) !== "ok") {
    await db.delete(emailCodes).where(eq(emailCodes.userId, userId));
    throw new ServiceError("The email couldn't be sent. Check the address, or ask the instance owner to check email settings.");
  }
  return u.email;
}

export async function verifyEmailCode(userId: string, rawCode: string): Promise<void> {
  const code = normalizeCode(rawCode);
  if (!code) throw new ServiceError("Enter the 6-digit code.", "code");
  const db = getDb();
  const [[u], [c]] = await Promise.all([
    db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1),
    db.select().from(emailCodes).where(eq(emailCodes.userId, userId)).limit(1),
  ]);
  if (!u || !c || c.email !== u.email || c.expiresAt <= new Date() || c.attempts >= CODE_TRIES) throw new ServiceError("That code has expired. Send a new one.", "code");
  const ok = timingSafeEqual(Buffer.from(c.codeHash), Buffer.from(codeHash(userId, u.email, code)));
  if (!ok) {
    await db.update(emailCodes).set({ attempts: c.attempts + 1 }).where(eq(emailCodes.userId, userId));
    throw new ServiceError(c.attempts + 1 >= CODE_TRIES ? "Too many wrong codes. Send a new one." : "That code isn't right.", "code");
  }
  await db.transaction(async (tx) => {
    await tx.update(user).set({ emailVerified: true, updatedAt: new Date() }).where(and(eq(user.id, userId), eq(user.email, c.email)));
    await tx.delete(emailCodes).where(eq(emailCodes.userId, userId));
    await audit(tx, { actorId: userId, action: "user.email_verified", targetType: "user", targetId: userId });
  });
}

// ---------------------------------------------------------------------------------------------
// Password reset by email (FR-092) and invite emails (FR-005)

export const EMAIL_RESET_MINUTES = 60;

/**
 * Self-service reset. Always looks the same to the caller (no account enumeration); sends only to
 * a verified email, at most once per 10 minutes per account.
 */
export async function requestPasswordEmail(rawUsername: string): Promise<void> {
  const cfg = await emailConfig();
  if (!cfg) return;
  const username = normalizeUsername(rawUsername);
  if (!username) return;
  const db = getDb();
  const [u] = await db
    .select({ id: user.id, email: user.email, verified: user.emailVerified, placeholder: user.emailIsPlaceholder, memberType: user.memberType, disabledAt: user.disabledAt, isDemoPersona: user.isDemoPersona })
    .from(user)
    .where(eq(user.username, username))
    .limit(1);
  if (!u || !u.verified || u.placeholder || u.memberType !== "human" || u.disabledAt || u.isDemoPersona) return;
  const [recent] = await db
    .select({ id: passwordResetLinks.id })
    .from(passwordResetLinks)
    .where(and(eq(passwordResetLinks.userId, u.id), gte(passwordResetLinks.createdAt, new Date(Date.now() - 10 * 60_000))))
    .limit(1);
  if (recent) return;
  // Instance-wide cap protects the Resend free quota (100 emails a day) from abuse.
  const lastHour = await db.select({ id: passwordResetLinks.id }).from(passwordResetLinks).where(and(isNull(passwordResetLinks.createdBy), gte(passwordResetLinks.createdAt, new Date(Date.now() - 3_600_000)))).limit(20);
  if (lastHour.length >= 20) return;
  const token = newToken();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(passwordResetLinks).set({ expiresAt: now }).where(and(eq(passwordResetLinks.userId, u.id), isNull(passwordResetLinks.usedAt), gt(passwordResetLinks.expiresAt, now)));
    await tx.insert(passwordResetLinks).values({ userId: u.id, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + EMAIL_RESET_MINUTES * 60_000), createdBy: null });
    await audit(tx, { actorId: u.id, action: "user.reset_link_emailed", targetType: "user", targetId: u.id });
  });
  await sendResend(
    cfg,
    u.email,
    emailMessage({ title: "Reset your TrueZehn password", body: `Someone (hopefully you) asked to reset the password for @${username}. The link works once, for ${EMAIL_RESET_MINUTES} minutes. If it wasn't you, ignore this email; your password stays the same.`, url: `${siteUrl()}/reset/${token}`, action: "Choose a new password" }),
    `tz-reset-${u.id}-${now.getTime()}`,
  );
}

export async function emailInvite(actor: Actor, to: string, link: string, workspaceName: string): Promise<{ ok: boolean; message: string }> {
  assertCan(actor.role, "invites.create");
  if (!isEmail(to)) return { ok: false, message: "That email address doesn't look right." };
  const cfg = await emailConfig();
  if (!cfg) return { ok: false, message: "Email isn't set up on this instance." };
  const [me] = await getDb().select({ name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
  const r = await sendResend(
    cfg,
    to,
    emailMessage({ title: `${me?.name ?? "A teammate"} invited you to ${workspaceName} on TrueZehn`, body: "TrueZehn turns your team's work into a short Morning Brief. Create an account (no email needed) or sign in, and you'll join the workspace.", url: link, action: "Join the workspace" }),
    `tz-invite-${hashToken(link).slice(0, 24)}-${to}`,
  );
  const outcome = classify("email", r.status, r.error);
  await audit(getDb(), { workspaceId: actor.workspaceId, actorId: actor.userId, action: "invite.emailed", targetType: "invite", metadata: { ok: outcome === "ok" } });
  return outcome === "ok" ? { ok: true, message: `Invite emailed to ${to}.` } : { ok: false, message: describe("email", outcome, r.status, r.error) ?? "Not sent." };
}

// ---------------------------------------------------------------------------------------------
// Dead-letter view (FR-086): deliveries and channel posts that failed or gave up

export type DeliveryProblem = { kind: "delivery" | "post"; id: string; channel: string; who: string; title: string; status: string; reason: string | null; attempts: number; updatedAt: Date };

export async function deliveryProblems(actor: Actor): Promise<DeliveryProblem[]> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [d, p] = await Promise.all([
    db
      .select({ id: notificationDeliveries.id, channel: notificationDeliveries.channel, who: user.name, title: notifications.title, status: notificationDeliveries.status, reason: notificationDeliveries.reason, attempts: notificationDeliveries.attempts, updatedAt: notificationDeliveries.updatedAt })
      .from(notificationDeliveries)
      .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
      .innerJoin(workspaceMembers, eq(workspaceMembers.id, notifications.recipientMemberId))
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(and(eq(notifications.workspaceId, actor.workspaceId), inArray(notificationDeliveries.status, ["failed", "dead", "queued"]), gte(notificationDeliveries.updatedAt, since)))
      .orderBy(desc(notificationDeliveries.updatedAt))
      .limit(100),
    db
      .select()
      .from(channelPosts)
      .where(and(eq(channelPosts.workspaceId, actor.workspaceId), inArray(channelPosts.status, ["failed", "dead", "queued"]), gte(channelPosts.updatedAt, since)))
      .orderBy(desc(channelPosts.updatedAt))
      .limit(100),
  ]);
  return [
    ...d.map((x) => ({ kind: "delivery" as const, ...x })),
    ...p.map((x) => ({ kind: "post" as const, id: x.id, channel: x.provider, who: "Shared channel", title: `${x.payload.title}: ${x.payload.body ?? ""}`.slice(0, 200), status: x.status, reason: x.reason, attempts: x.attempts, updatedAt: x.updatedAt })),
  ].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** Admin: try a failed delivery again now, with a fresh set of attempts. */
export async function retryProblem(actor: Actor, kind: "delivery" | "post", id: string): Promise<string> {
  assertCan(actor.role, "workspace.update");
  const db = getDb();
  if (kind === "post") {
    const [p] = await db.select({ id: channelPosts.id }).from(channelPosts).where(and(eq(channelPosts.id, id), eq(channelPosts.workspaceId, actor.workspaceId))).limit(1);
    if (!p) throw new ServiceError("That delivery doesn't exist.");
    await db.update(channelPosts).set({ status: "queued", attempts: 0, nextAttemptAt: null }).where(eq(channelPosts.id, id));
    return deliverPost(id);
  }
  const [d] = await db
    .select({ id: notificationDeliveries.id })
    .from(notificationDeliveries)
    .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .where(and(eq(notificationDeliveries.id, id), eq(notifications.workspaceId, actor.workspaceId), inArray(notificationDeliveries.channel, ["email", "teams", "slack"])))
    .limit(1);
  if (!d) throw new ServiceError("That delivery doesn't exist.");
  await db.update(notificationDeliveries).set({ status: "queued", attempts: 0, nextAttemptAt: null }).where(eq(notificationDeliveries.id, id));
  return deliverNotification(id);
}
