/**
 * Sends notifications to email, Slack and Microsoft Teams, and posts to shared channels
 * (FR-015, FR-029, FR-085, FR-086, FR-088). Function-safe: relative imports only, so the retry
 * workload can call it directly.
 *
 * The first attempt happens inline when the notification is created. Transient failures queue a
 * delayed Async Workloads event (no polling); maintenance.daily sweeps up anything whose event was lost.
 */
import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { getDb } from "../db";
import { channelLinks, channelPosts, integrationConnections, notificationDeliveries, notifications, user, workspaceMembers, workspaces } from "../db/schema";
import type { ChannelPostPayload } from "../db/schema/channels";
import type { ChannelEvents } from "../db/schema/integrations";
import { decrypt } from "../github/crypto";
import { BUILD_SITE_URL } from "../platform/build-context.generated";
import { getDeployContext } from "../platform/context";
import { pushToUser } from "../push/send";
import { emailConfig } from "./config";
import { digestMessage, emailMessage, slackMessage, teamsMessage, type Message } from "./messages";
import { postSlackWebhook, postTeams, sendResend, slackApi, type HttpResult } from "./providers";
import { classify, describe, nextStep, type Outcome, type Provider } from "./retry";

export const EXTERNAL = ["email", "teams", "slack"] as const;
export type External = (typeof EXTERNAL)[number];

export function siteUrl(): string {
  return (BUILD_SITE_URL || process.env.URL || "http://localhost:8888").replace(/\/$/, "");
}

type SlackSecrets = { botToken: string; webhookUrl: string };

async function slackConnection(workspaceId: string) {
  const [c] = await getDb()
    .select()
    .from(integrationConnections)
    .where(and(eq(integrationConnections.workspaceId, workspaceId), eq(integrationConnections.provider, "slack")))
    .limit(1);
  return c?.secrets ? { ...c, s: JSON.parse(decrypt(c.secrets)) as SlackSecrets } : null;
}

export type Readiness = Record<External, boolean> & { why: Partial<Record<External, string>> };

/** Whether each channel can reach this person now, and why not when it can't (FR-088). */
export async function channelReadiness(userId: string, memberId: string, workspaceId: string): Promise<Readiness> {
  const db = getDb();
  const [[u], links, cfg, slack] = await Promise.all([
    db.select({ email: user.email, verified: user.emailVerified, placeholder: user.emailIsPlaceholder }).from(user).where(eq(user.id, userId)).limit(1),
    db.select({ provider: channelLinks.provider, status: channelLinks.status, lastError: channelLinks.lastError }).from(channelLinks).where(eq(channelLinks.memberId, memberId)),
    emailConfig(),
    db.select({ status: integrationConnections.status, lastError: integrationConnections.lastError }).from(integrationConnections).where(and(eq(integrationConnections.workspaceId, workspaceId), eq(integrationConnections.provider, "slack"))).limit(1),
  ]);
  const why: Readiness["why"] = {};
  const email = Boolean(cfg && u?.verified && !u.placeholder);
  if (cfg && u && !email) why.email = "Add and verify your email in Account";
  const t = links.find((l) => l.provider === "teams");
  if (t?.status === "error") why.teams = `Teams disconnected: ${t.lastError ?? "reconnect it"}`;
  const s = links.find((l) => l.provider === "slack");
  const slackOk = slack[0]?.status === "active";
  if (s && !slackOk) why.slack = "Slack was disconnected from this workspace";
  else if (s?.status === "error") why.slack = `Slack disconnected: ${s.lastError ?? "reconnect it"}`;
  return { email, teams: t?.status === "active", slack: Boolean(slackOk && s?.status === "active"), why };
}

async function sendTo(channel: External, dest: { userId: string; memberId: string; workspaceId: string }, msg: Message, key: string): Promise<{ provider: Provider; r: HttpResult; linkId?: string; connId?: string } | { skip: string }> {
  const db = getDb();
  if (channel === "email") {
    const cfg = await emailConfig();
    if (!cfg) return { skip: "Email isn't set up on this instance" };
    const [u] = await db.select({ email: user.email, verified: user.emailVerified, placeholder: user.emailIsPlaceholder }).from(user).where(eq(user.id, dest.userId)).limit(1);
    if (!u?.verified || u.placeholder) return { skip: "No verified email on the account" };
    return { provider: "email", r: await sendResend(cfg, u.email, emailMessage(msg), key) };
  }
  const [link] = await db.select().from(channelLinks).where(and(eq(channelLinks.memberId, dest.memberId), eq(channelLinks.provider, channel))).limit(1);
  if (!link) return { skip: `${channel === "teams" ? "Teams" : "Slack"} isn't connected for this person` };
  if (link.status !== "active") return { skip: `Disconnected: ${link.lastError ?? "reconnect it in Settings → Notifications"}` };
  if (channel === "teams") return { provider: "teams", linkId: link.id, r: await postTeams(decrypt(link.target), teamsMessage(msg)) };
  const conn = await slackConnection(dest.workspaceId);
  if (!conn || conn.status !== "active") return { skip: "Slack was disconnected from this workspace" };
  return { provider: "slack", linkId: link.id, connId: conn.id, r: await slackApi(conn.s.botToken, "chat.postMessage", { channel: decrypt(link.target), ...slackMessage(msg) }) };
}

/** Workspace-wide token problems (revoked app) mark the connection, not just one person's link. */
const SLACK_WORKSPACE_ERRORS = new Set(["invalid_auth", "account_inactive", "token_revoked", "token_expired", "not_authed", "missing_scope", "team_disabled"]);

async function markOutcome(sent: { provider: Provider; r: HttpResult; linkId?: string; connId?: string }, outcome: Outcome, reason: string | null) {
  const db = getDb();
  if (sent.linkId) {
    if (outcome === "ok") await db.update(channelLinks).set({ status: "active", failures: 0, lastError: null, lastSuccessAt: new Date() }).where(eq(channelLinks.id, sent.linkId));
    else if (outcome === "disconnected" && !(sent.provider === "slack" && SLACK_WORKSPACE_ERRORS.has(sent.r.error ?? ""))) {
      await db.update(channelLinks).set({ status: "error", lastError: reason?.slice(0, 200) ?? "Disconnected" }).where(eq(channelLinks.id, sent.linkId));
    }
  }
  if (sent.connId && outcome === "disconnected" && SLACK_WORKSPACE_ERRORS.has(sent.r.error ?? "")) {
    await db.update(integrationConnections).set({ status: "error", lastError: `Slack refused the app's token (${sent.r.error}). Reconnect Slack.` }).where(eq(integrationConnections.id, sent.connId));
  }
}

async function queueRetry(kind: "delivery" | "post", id: string, delayMs: number): Promise<void> {
  try {
    await new AsyncWorkloadsClient().send("truezehn.channel.retry", { data: { context: getDeployContext(), kind, id }, delayUntil: Date.now() + delayMs });
  } catch (e) {
    // maintenance.daily retries anything still queued, so a lost event only delays delivery.
    console.error("retry event not queued", e instanceof Error ? e.message : e);
  }
}

function footerFor(slug: string): string {
  return `You get this because of your notification preferences in TrueZehn. Change them at ${siteUrl()}/w/${slug}/settings/notifications`;
}

/** One attempt for a queued personal delivery. Safe to call twice: only queued rows are sent. */
export async function deliverNotification(deliveryId: string): Promise<string> {
  const db = getDb();
  const [d] = await db
    .select({
      id: notificationDeliveries.id,
      channel: notificationDeliveries.channel,
      status: notificationDeliveries.status,
      attempts: notificationDeliveries.attempts,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      lines: notifications.lines,
      workspaceId: notifications.workspaceId,
      memberId: notifications.recipientMemberId,
      userId: workspaceMembers.userId,
      memberStatus: workspaceMembers.status,
      disabledAt: user.disabledAt,
      slug: workspaces.slug,
    })
    .from(notificationDeliveries)
    .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, notifications.recipientMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .innerJoin(workspaces, eq(workspaces.id, notifications.workspaceId))
    .where(eq(notificationDeliveries.id, deliveryId))
    .limit(1);
  if (!d || d.status !== "queued" || !(EXTERNAL as readonly string[]).includes(d.channel)) return "skipped";
  const done = (status: "sent" | "queued" | "failed" | "dead" | "suppressed", reason: string | null, attempts = d.attempts, nextAttemptAt: Date | null = null) =>
    db.update(notificationDeliveries).set({ status, reason, attempts, nextAttemptAt, updatedAt: new Date() }).where(and(eq(notificationDeliveries.id, d.id), eq(notificationDeliveries.status, "queued")));
  if (d.memberStatus !== "active" || d.disabledAt) {
    await done("suppressed", "Account disabled");
    return "suppressed";
  }
  const msg: Message = { title: d.title, body: d.body, url: `${siteUrl()}${d.href}`, lines: d.lines ?? undefined, footer: footerFor(d.slug) };
  const sent = await sendTo(d.channel as External, d, msg, `tz-${d.id}-${d.attempts + 1}`);
  if ("skip" in sent) {
    await done("suppressed", sent.skip);
    return "suppressed";
  }
  const outcome = classify(sent.provider, sent.r.status, sent.r.error);
  const step = nextStep(d.attempts, outcome);
  const reason = describe(sent.provider, outcome, sent.r.status, sent.r.error);
  await done(step.status, reason, step.attempts, step.delayMs ? new Date(Date.now() + step.delayMs) : null);
  await markOutcome(sent, outcome, reason);
  if (step.delayMs) await queueRetry("delivery", d.id, step.delayMs);
  return step.status;
}

/** Sends every queued external delivery of a notification (called right after it's created). */
export async function deliverQueued(notificationId: string): Promise<void> {
  const rows = await getDb()
    .select({ id: notificationDeliveries.id })
    .from(notificationDeliveries)
    .where(and(eq(notificationDeliveries.notificationId, notificationId), eq(notificationDeliveries.status, "queued"), inArray(notificationDeliveries.channel, [...EXTERNAL])));
  await Promise.all(rows.map((r) => deliverNotification(r.id).catch((e) => console.error("delivery failed", e instanceof Error ? e.message : e))));
}

/** Sends a one-off message to a person's channel (Settings → Send a test). Not recorded as a notification. */
export async function sendTest(channel: External, dest: { userId: string; memberId: string; workspaceId: string; slug: string }): Promise<{ ok: boolean; message: string }> {
  const msg: Message = { title: "Test from TrueZehn", body: "This channel works. Notifications you route here will look like this.", url: `${siteUrl()}/w/${dest.slug}/notifications`, footer: footerFor(dest.slug) };
  const sent = await sendTo(channel, dest, msg, `tz-test-${dest.memberId}-${channel}-${Date.now()}`);
  if ("skip" in sent) return { ok: false, message: sent.skip };
  const outcome = classify(sent.provider, sent.r.status, sent.r.error);
  const reason = describe(sent.provider, outcome, sent.r.status, sent.r.error);
  await markOutcome(sent, outcome, reason);
  return outcome === "ok" ? { ok: true, message: "Test sent. Check the channel." } : { ok: false, message: reason ?? "Not sent." };
}

// ---------------------------------------------------------------------------------------------
// Shared workspace channels (Slack channel picked at install, Teams channel workflow)

type ChannelConn = { id: string; provider: "slack" | "teams"; events: ChannelEvents; send: (m: Message) => Promise<HttpResult> };

async function workspaceChannels(workspaceId: string): Promise<ChannelConn[]> {
  const rows = await getDb()
    .select()
    .from(integrationConnections)
    .where(and(eq(integrationConnections.workspaceId, workspaceId), inArray(integrationConnections.provider, ["slack", "teams"]), eq(integrationConnections.status, "active")));
  return rows
    .filter((r) => r.secrets)
    .map((r) => {
      const events = r.config.events ?? { decisions: true, shipped: false };
      if (r.provider === "slack") {
        const s = JSON.parse(decrypt(r.secrets!)) as SlackSecrets;
        return { id: r.id, provider: "slack" as const, events, send: (m: Message) => postSlackWebhook(s.webhookUrl, slackMessage(m)) };
      }
      const { url } = JSON.parse(decrypt(r.secrets!)) as { url: string };
      return { id: r.id, provider: "teams" as const, events, send: (m: Message) => postTeams(url, teamsMessage(m)) };
    });
}

/**
 * Posts a workspace-visible record to the shared channels that asked for it. Callers must only
 * pass records everyone in the workspace can see: channel members may not be TrueZehn members.
 */
export async function postToWorkspaceChannels(input: { workspaceId: string; event: keyof ChannelEvents; dedupeKey: string; payload: ChannelPostPayload }): Promise<void> {
  const conns = (await workspaceChannels(input.workspaceId)).filter((c) => c.events[input.event]);
  for (const c of conns) {
    const [row] = await getDb()
      .insert(channelPosts)
      .values({ workspaceId: input.workspaceId, provider: c.provider, dedupeKey: input.dedupeKey, payload: input.payload })
      .onConflictDoNothing()
      .returning({ id: channelPosts.id });
    if (row) await deliverPost(row.id);
  }
}

export async function deliverPost(postId: string): Promise<string> {
  const db = getDb();
  const [p] = await db.select({ post: channelPosts, slug: workspaces.slug }).from(channelPosts).innerJoin(workspaces, eq(workspaces.id, channelPosts.workspaceId)).where(eq(channelPosts.id, postId)).limit(1);
  if (!p || p.post.status !== "queued") return "skipped";
  const conn = (await workspaceChannels(p.post.workspaceId)).find((c) => c.provider === p.post.provider);
  const update = (status: "sent" | "queued" | "failed" | "dead", reason: string | null, attempts: number, nextAttemptAt: Date | null) =>
    db.update(channelPosts).set({ status, reason, attempts, nextAttemptAt, updatedAt: new Date() }).where(and(eq(channelPosts.id, postId), eq(channelPosts.status, "queued")));
  if (!conn) {
    await update("failed", `${p.post.provider === "slack" ? "Slack" : "Teams"} channel was disconnected`, p.post.attempts, null);
    return "failed";
  }
  const pl = p.post.payload;
  const r = await conn.send({ title: pl.title, body: pl.body, lines: pl.lines, url: `${siteUrl()}/w/${p.slug}${pl.path}` });
  const outcome = classify(conn.provider, r.status, r.error);
  const step = nextStep(p.post.attempts, outcome);
  const reason = describe(conn.provider, outcome, r.status, r.error);
  await update(step.status, reason, step.attempts, step.delayMs ? new Date(Date.now() + step.delayMs) : null);
  if (outcome === "disconnected") await db.update(integrationConnections).set({ status: "error", lastError: reason }).where(eq(integrationConnections.id, conn.id));
  if (step.delayMs) await queueRetry("post", postId, step.delayMs);
  return step.status;
}

export async function sendChannelTest(workspaceId: string, provider: "slack" | "teams", slug: string): Promise<{ ok: boolean; message: string }> {
  const conn = (await workspaceChannels(workspaceId)).find((c) => c.provider === provider);
  if (!conn) return { ok: false, message: "Not connected." };
  const r = await conn.send({ title: "TrueZehn is connected", body: "Workspace updates you choose will be posted here.", url: `${siteUrl()}/w/${slug}/activity` });
  const outcome = classify(provider, r.status, r.error);
  return outcome === "ok" ? { ok: true, message: "Test posted to the channel." } : { ok: false, message: describe(provider, outcome, r.status, r.error) ?? "Not sent." };
}

// ---------------------------------------------------------------------------------------------
// maintenance.daily: digests and the retry safety net

/** Sends one digest per person and channel for notifications held as "digest" (Daily digest, quiet hours). */
export async function sendDigests(now = new Date()): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({
      id: notificationDeliveries.id,
      channel: notificationDeliveries.channel,
      title: notifications.title,
      body: notifications.body,
      memberId: notifications.recipientMemberId,
      workspaceId: notifications.workspaceId,
      userId: workspaceMembers.userId,
      memberStatus: workspaceMembers.status,
      slug: workspaces.slug,
    })
    .from(notificationDeliveries)
    .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, notifications.recipientMemberId))
    .innerJoin(workspaces, eq(workspaces.id, notifications.workspaceId))
    .where(and(eq(notificationDeliveries.status, "digest"), lt(notificationDeliveries.createdAt, now)))
    .limit(2000);
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = `${r.memberId}:${r.channel}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  let sent = 0;
  for (const g of groups.values()) {
    const first = g[0];
    const ids = g.map((x) => x.id);
    const mark = (status: "sent" | "failed" | "suppressed", reason: string | null) =>
      db.update(notificationDeliveries).set({ status, reason, attempts: 1, updatedAt: new Date() }).where(inArray(notificationDeliveries.id, ids));
    if (first.memberStatus !== "active") {
      await mark("suppressed", "Account disabled");
      continue;
    }
    const url = `${siteUrl()}/w/${first.slug}/notifications`;
    if (first.channel === "push") {
      const r = await pushToUser(first.userId, { title: `TrueZehn: ${g.length} ${g.length === 1 ? "update" : "updates"} while you were away`, body: g[0].title, url: `/w/${first.slug}/notifications`, tag: `digest-${first.memberId}` });
      await mark(r.sent ? "sent" : "failed", r.sent ? "Sent in the daily digest" : r.reason);
      sent += r.sent ? 1 : 0;
      continue;
    }
    if (!(EXTERNAL as readonly string[]).includes(first.channel)) continue;
    const msg = digestMessage(g, url, footerFor(first.slug));
    const out = await sendTo(first.channel as External, first, msg, `tz-digest-${first.memberId}-${first.channel}-${now.toISOString().slice(0, 10)}`);
    if ("skip" in out) {
      await mark("suppressed", out.skip);
      continue;
    }
    const outcome = classify(out.provider, out.r.status, out.r.error);
    await markOutcome(out, outcome, describe(out.provider, outcome, out.r.status, out.r.error));
    await mark(outcome === "ok" ? "sent" : "failed", outcome === "ok" ? "Sent in the daily digest" : describe(out.provider, outcome, out.r.status, out.r.error));
    if (outcome === "ok") sent++;
  }
  return sent;
}

/** Retries queued deliveries and posts whose retry event never arrived (older than 10 minutes). */
export async function retryStragglers(now = new Date()): Promise<number> {
  const db = getDb();
  const cutoff = new Date(now.getTime() - 10 * 60_000);
  const [d, p] = await Promise.all([
    db
      .select({ id: notificationDeliveries.id })
      .from(notificationDeliveries)
      .where(and(eq(notificationDeliveries.status, "queued"), inArray(notificationDeliveries.channel, [...EXTERNAL]), lt(notificationDeliveries.updatedAt, cutoff), or(isNull(notificationDeliveries.nextAttemptAt), lt(notificationDeliveries.nextAttemptAt, cutoff))))
      .limit(200),
    db
      .select({ id: channelPosts.id })
      .from(channelPosts)
      .where(and(eq(channelPosts.status, "queued"), lt(channelPosts.updatedAt, cutoff), or(isNull(channelPosts.nextAttemptAt), lt(channelPosts.nextAttemptAt, cutoff))))
      .limit(200),
  ]);
  for (const r of d) await deliverNotification(r.id).catch(() => null);
  for (const r of p) await deliverPost(r.id).catch(() => null);
  return d.length + p.length;
}
