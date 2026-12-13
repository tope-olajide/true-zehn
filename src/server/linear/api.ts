/**
 * Minimal Linear client (Task 29), function-safe: OAuth code exchange and refresh, GraphQL, and the
 * instance's Linear OAuth app credentials. Access tokens last about a day and refresh tokens rotate,
 * so every refresh stores the new pair.
 */
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { integrationApps } from "../db/schema";
import { decrypt } from "../github/crypto";

export type LinearAppSecrets = { clientSecret: string; webhookSecret: string };
export type LinearApp = { clientId: string; secrets: LinearAppSecrets };
export type LinearTokens = { accessToken: string; refreshToken: string | null; expiresAt: number | null };

export async function getLinearApp(): Promise<LinearApp | null> {
  const [row] = await getDb().select().from(integrationApps).where(eq(integrationApps.provider, "linear")).limit(1);
  if (!row) return null;
  return { clientId: row.appId, secrets: JSON.parse(decrypt(row.secrets)) as LinearAppSecrets };
}

export class LinearError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function tokenRequest(body: Record<string, string>): Promise<LinearTokens> {
  const res = await fetch("https://api.linear.app/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) throw new LinearError(`Linear sign-in failed (${data.error ?? res.status})`, res.status);
  return { accessToken: data.access_token, refreshToken: data.refresh_token ?? null, expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null };
}

export function exchangeCode(app: LinearApp, code: string, redirectUri: string): Promise<LinearTokens> {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: app.clientId, client_secret: app.secrets.clientSecret });
}

export function refreshTokens(app: LinearApp, refreshToken: string): Promise<LinearTokens> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: app.clientId, client_secret: app.secrets.clientSecret });
}

export async function linearQuery<T>(accessToken: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch("https://api.linear.app/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message?: string }[] };
  if (!res.ok || data.errors?.length || !data.data) throw new LinearError(`Linear ${res.status}: ${data.errors?.[0]?.message ?? "request failed"}`.slice(0, 200), res.status);
  return data.data;
}

export async function revokeToken(accessToken: string): Promise<void> {
  await fetch("https://api.linear.app/oauth/revoke", { method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
}
