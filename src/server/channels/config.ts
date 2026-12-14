/**
 * Instance-level channel apps (FR-085, FR-093): the Resend sender for email and the Slack app's
 * OAuth credentials. Stored encrypted in integration_apps; function-safe (relative imports).
 */
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { integrationApps } from "../db/schema";
import { decrypt, encrypt } from "../github/crypto";

export type EmailConfig = { from: string; apiKey: string };
/** signingSecret verifies slash commands and modal submissions (older setups may not have it yet). */
export type SlackApp = { clientId: string; clientSecret: string; appId: string | null; signingSecret: string | null };

let emailCache: { v: EmailConfig | null; at: number } | null = null;
let slackCache: { v: SlackApp | null; at: number } | null = null;
const TTL = 300_000;

export async function emailConfig(): Promise<EmailConfig | null> {
  if (emailCache && Date.now() - emailCache.at < TTL) return emailCache.v;
  const [row] = await getDb().select().from(integrationApps).where(eq(integrationApps.provider, "resend")).limit(1);
  const v = row ? { from: row.appId, apiKey: (JSON.parse(decrypt(row.secrets)) as { apiKey: string }).apiKey } : null;
  emailCache = { v, at: Date.now() };
  return v;
}

export async function saveEmailConfig(cfg: EmailConfig, ownerId: string): Promise<void> {
  const values = { provider: "resend", appId: cfg.from, slug: "resend", name: "Email (Resend)", htmlUrl: "https://resend.com/emails", secrets: encrypt(JSON.stringify({ apiKey: cfg.apiKey })), createdBy: ownerId, createdAt: new Date() };
  await getDb().insert(integrationApps).values(values).onConflictDoUpdate({ target: integrationApps.provider, set: values });
  emailCache = null;
}

export async function removeEmailConfig(): Promise<void> {
  await getDb().delete(integrationApps).where(eq(integrationApps.provider, "resend"));
  emailCache = null;
}

export async function slackApp(): Promise<SlackApp | null> {
  if (slackCache && Date.now() - slackCache.at < TTL) return slackCache.v;
  const [row] = await getDb().select().from(integrationApps).where(eq(integrationApps.provider, "slack")).limit(1);
  const s = row ? (JSON.parse(decrypt(row.secrets)) as { clientSecret: string; signingSecret?: string }) : null;
  const v = row && s ? { clientId: row.appId, appId: row.slug === "slack" ? null : row.slug, clientSecret: s.clientSecret, signingSecret: s.signingSecret ?? null } : null;
  slackCache = { v, at: Date.now() };
  return v;
}

export async function saveSlackApp(app: SlackApp, ownerId: string): Promise<void> {
  const values = {
    provider: "slack",
    appId: app.clientId,
    slug: app.appId ?? "slack",
    name: "TrueZehn for Slack",
    htmlUrl: app.appId ? `https://api.slack.com/apps/${app.appId}` : "https://api.slack.com/apps",
    secrets: encrypt(JSON.stringify({ clientSecret: app.clientSecret, signingSecret: app.signingSecret })),
    createdBy: ownerId,
    createdAt: new Date(),
  };
  await getDb().insert(integrationApps).values(values).onConflictDoUpdate({ target: integrationApps.provider, set: values });
  slackCache = null;
}

export async function removeSlackApp(): Promise<void> {
  await getDb().delete(integrationApps).where(eq(integrationApps.provider, "slack"));
  slackCache = null;
}

export async function appStatus(provider: "resend" | "slack"): Promise<{ appId: string; slug: string; htmlUrl: string; createdAt: Date } | null> {
  const [r] = await getDb()
    .select({ appId: integrationApps.appId, slug: integrationApps.slug, htmlUrl: integrationApps.htmlUrl, createdAt: integrationApps.createdAt })
    .from(integrationApps)
    .where(eq(integrationApps.provider, provider))
    .limit(1);
  return r ?? null;
}

/** Bot scopes: post messages and DMs, read member names, pick a channel, and the /truezehn command. */
export const SLACK_SCOPES = ["chat:write", "im:write", "users:read", "incoming-webhook", "commands"] as const;

/** Slack app manifest, opened with Slack's "Create app from manifest" link. */
export function slackManifest(origin: string) {
  return {
    display_information: { name: "TrueZehn", description: "Morning Briefs, check-in reminders and team updates from TrueZehn.", background_color: "#1c1c1a" },
    features: {
      bot_user: { display_name: "TrueZehn", always_online: false },
      slash_commands: [{ command: "/truezehn", url: `${origin}/api/integrations/slack/commands`, description: "Check in, post a goal update, or ask Zehn", usage_hint: "checkin | update | ask <question>", should_escape: false }],
    },
    oauth_config: { redirect_urls: [`${origin}/api/integrations/slack/callback`], scopes: { bot: [...SLACK_SCOPES] } },
    settings: { interactivity: { is_enabled: true, request_url: `${origin}/api/integrations/slack/interactive` }, org_deploy_enabled: false, socket_mode_enabled: false, token_rotation_enabled: false },
  };
}
