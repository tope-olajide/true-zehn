/** Minimal GitHub REST client for the App (no SDK). Function-safe: no framework imports. */
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { integrationApps } from "../db/schema";
import { appJwt, decrypt } from "./crypto";

const API = "https://api.github.com";
const UA = "TrueZehn";

export type AppSecrets = { pem: string; webhookSecret: string; clientId: string; clientSecret: string };

export async function getGithubApp(): Promise<(typeof integrationApps.$inferSelect & { secretsPlain: AppSecrets }) | null> {
  const [row] = await getDb().select().from(integrationApps).where(eq(integrationApps.provider, "github")).limit(1);
  if (!row) return null;
  return { ...row, secretsPlain: JSON.parse(decrypt(row.secrets)) as AppSecrets };
}

export class GithubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function gh<T>(path: string, auth: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": UA, Authorization: auth, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new GithubError(`GitHub ${res.status} on ${path.split("?")[0]}`, res.status);
  return (await res.json()) as T;
}

/** Exchanges a manifest code for the new app's credentials (one-time, unauthenticated). */
export async function convertManifest(code: string) {
  const res = await fetch(`${API}/app-manifests/${encodeURIComponent(code)}/conversions`, {
    method: "POST",
    headers: { Accept: "application/vnd.github+json", "User-Agent": UA },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new GithubError(`GitHub ${res.status} converting the manifest`, res.status);
  return (await res.json()) as { id: number; slug: string; name: string; html_url: string; pem: string; webhook_secret: string; client_id: string; client_secret: string };
}

const tokenCache = new Map<string, { token: string; exp: number }>();

export async function installationToken(installationId: string): Promise<string> {
  const hit = tokenCache.get(installationId);
  if (hit && hit.exp - Date.now() > 120_000) return hit.token;
  const app = await getGithubApp();
  if (!app) throw new Error("The GitHub App isn't configured.");
  const jwt = appJwt(app.appId, app.secretsPlain.pem);
  const r = await gh<{ token: string; expires_at: string }>(`/app/installations/${installationId}/access_tokens`, `Bearer ${jwt}`, { method: "POST" });
  tokenCache.set(installationId, { token: r.token, exp: Date.parse(r.expires_at) });
  return r.token;
}

export async function getInstallation(installationId: string) {
  const app = await getGithubApp();
  if (!app) throw new Error("The GitHub App isn't configured.");
  return gh<{ id: number; account: { login: string } | null; app_id: number }>(`/app/installations/${installationId}`, `Bearer ${appJwt(app.appId, app.secretsPlain.pem)}`);
}

export async function installationRepos(installationId: string) {
  const token = await installationToken(installationId);
  const r = await gh<{ repositories: { id: number; full_name: string; private: boolean; default_branch: string }[] }>(`/installation/repositories?per_page=100`, `token ${token}`);
  return r.repositories.map((x) => ({ id: x.id, fullName: x.full_name, private: x.private, defaultBranch: x.default_branch }));
}
