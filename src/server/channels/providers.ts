/**
 * HTTP calls to Resend, Slack and Microsoft Teams. Function-safe (no framework imports). Every
 * call has a timeout and never follows redirects, so a destination can't bounce us elsewhere.
 */
import type { EmailContent, SlackContent } from "./messages";

export type HttpResult = { status: number; error: string | null; data?: Record<string, unknown> };

const TIMEOUT_MS = 10_000;

async function call(url: string, init: RequestInit): Promise<{ status: number; text: string }> {
  try {
    const res = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: res.status, text: await res.text().catch(() => "") };
  } catch {
    return { status: 0, text: "" };
  }
}

function json(text: string): Record<string, unknown> | undefined {
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** https://resend.com/docs/api-reference/emails/send-email */
export async function sendResend(cfg: { apiKey: string; from: string }, to: string, content: EmailContent, idempotencyKey: string): Promise<HttpResult> {
  const r = await call("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey.slice(0, 256) },
    body: JSON.stringify({ from: cfg.from, to: [to], subject: content.subject, html: content.html, text: content.text }),
  });
  const data = json(r.text);
  const ok = r.status >= 200 && r.status < 300;
  return { status: r.status, error: ok ? null : String(data?.message ?? data?.name ?? (r.text.slice(0, 120) || "")) || null, data };
}

/** Teams Workflows webhook ("When a Teams webhook request is received"). Answers 202 on success. */
export async function postTeams(url: string, payload: unknown): Promise<HttpResult> {
  const r = await call(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const ok = r.status >= 200 && r.status < 300;
  return { status: r.status, error: ok ? null : r.text.slice(0, 120) || null };
}

/** Slack Web API. Slack answers 200 with { ok: false, error } for most failures. */
export async function slackApi(token: string, method: string, body: Record<string, unknown>): Promise<HttpResult> {
  const r = await call(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
  const data = json(r.text);
  return { status: r.status, error: data?.ok === true ? null : String(data?.error ?? (r.status ? "unexpected_response" : "")) || null, data };
}

/** Slack incoming webhook (the channel picked during "Add to Slack"). Answers "ok" or an error code. */
export async function postSlackWebhook(url: string, content: SlackContent): Promise<HttpResult> {
  const r = await call(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(content) });
  const ok = r.status === 200 && r.text.trim() === "ok";
  return { status: r.status, error: ok ? null : r.text.trim().slice(0, 80) || null };
}

/** https://api.slack.com/methods/oauth.v2.access */
export async function slackOAuthAccess(clientId: string, clientSecret: string, code: string, redirectUri: string): Promise<HttpResult> {
  const r = await call("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }).toString(),
  });
  const data = json(r.text);
  return { status: r.status, error: data?.ok === true ? null : String(data?.error ?? "oauth_failed"), data };
}

export function isSlackWebhookUrl(url: unknown): url is string {
  return typeof url === "string" && /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+$/.test(url);
}
