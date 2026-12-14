/** Generic OAuth 2.0 code and refresh exchanges for connector apps (function-safe). */
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { integrationApps } from "../db/schema";
import { decrypt } from "../github/crypto";
import { ProviderError } from "./http";
import type { AppId, ProviderDef, Tokens } from "./types";

export type AppCreds = { clientId: string; clientSecret: string; webhookSecret: string | null };

export async function appCreds(app: AppId): Promise<AppCreds | null> {
  const [row] = await getDb().select().from(integrationApps).where(eq(integrationApps.provider, `connector:${app}`)).limit(1);
  if (!row) return null;
  const s = JSON.parse(decrypt(row.secrets)) as { clientSecret: string; webhookSecret?: string | null };
  return { clientId: row.appId, clientSecret: s.clientSecret, webhookSecret: s.webhookSecret ?? null };
}

export function authorizeUrl(def: ProviderDef, clientId: string, redirectUri: string, state: string): string {
  if (!def.oauth) throw new Error(`${def.label} doesn't use OAuth.`);
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", state, ...(def.oauth.extraAuthorize ?? {}) });
  if (def.oauth.scopes.length) q.set("scope", def.oauth.scopes.join(def.oauth.scopeSeparator ?? " "));
  return `${def.oauth.authorizeUrl}?${q}`;
}

/** Builds the token request in the provider's style. Exported for tests. */
export function tokenRequest(def: ProviderDef, creds: AppCreds, body: Record<string, string>): { url: string; init: RequestInit } {
  if (!def.oauth) throw new Error(`${def.label} doesn't use OAuth.`);
  const basic = `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64")}`;
  if (def.oauth.tokenStyle === "basic-json") return { url: def.oauth.tokenUrl, init: { method: "POST", headers: { Authorization: basic, "Content-Type": "application/json" }, body: JSON.stringify(body) } };
  if (def.oauth.tokenStyle === "basic-form") return { url: def.oauth.tokenUrl, init: { method: "POST", headers: { Authorization: basic, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() } };
  const full = { ...body, client_id: creds.clientId, client_secret: creds.clientSecret };
  if (def.oauth.tokenStyle === "body-json") return { url: def.oauth.tokenUrl, init: { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(full) } };
  return { url: def.oauth.tokenUrl, init: { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(full).toString() } };
}

async function exchange(def: ProviderDef, creds: AppCreds, body: Record<string, string>): Promise<{ tokens: Tokens; raw: Record<string, unknown> }> {
  const { url, init } = tokenRequest(def, creds, body);
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const access = typeof raw.access_token === "string" ? raw.access_token : null;
  if (!res.ok || !access) throw new ProviderError(`${def.label} sign-in failed (${typeof raw.error === "string" ? raw.error : res.status})`, res.status);
  const expiresIn = typeof raw.expires_in === "number" ? raw.expires_in : null;
  return { tokens: { accessToken: access, refreshToken: typeof raw.refresh_token === "string" ? raw.refresh_token : null, expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : null }, raw };
}

export const exchangeCode = (def: ProviderDef, creds: AppCreds, code: string, redirectUri: string) => exchange(def, creds, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
export const refresh = (def: ProviderDef, creds: AppCreds, refreshToken: string) => exchange(def, creds, { grant_type: "refresh_token", refresh_token: refreshToken });
