/**
 * Jira and Confluence (Task 30), one Atlassian OAuth 2.0 (3LO) app. Jira: issues resolved as Done
 * become Shipped; dynamic webhooks (signed with the app's client secret as an HS256 JWT) expire after
 * 30 days and are refreshed daily. Confluence: pages created become Progress; synced daily (Atlassian
 * offers no webhooks to OAuth apps for Confluence).
 */
import { api, bearer, clip, isoDay, verifyHs256Jwt } from "./http";
import type { Account, ConnCtx, ExtItem, ProviderDef, Tokens } from "./types";

type Resource = { id: string; name: string; url: string; scopes: string[] };
type Me = { account_id: string; name?: string; email?: string };

async function siteFor(tokens: Tokens, scope: string): Promise<Account> {
  const [sites, me] = await Promise.all([
    api<Resource[]>("https://api.atlassian.com/oauth/token/accessible-resources", { headers: bearer(tokens.accessToken), label: "Atlassian" }),
    api<Me>("https://api.atlassian.com/me", { headers: bearer(tokens.accessToken), label: "Atlassian" }).catch(() => null),
  ]);
  const site = sites.find((s) => s.scopes.includes(scope)) ?? sites[0];
  if (!site) throw new Error("No Atlassian site was shared with TrueZehn.");
  return { accountId: site.id, accountName: site.name, viewerId: me?.account_id ?? null, extra: { siteUrl: site.url } };
}

// Jira ---------------------------------------------------------------------------------------------

export type JiraIssue = {
  id: string;
  key: string;
  self?: string;
  fields?: {
    summary?: string;
    description?: unknown;
    resolutiondate?: string | null;
    status?: { name?: string; statusCategory?: { key?: string } };
    assignee?: { accountId?: string; displayName?: string; emailAddress?: string } | null;
    project?: { key?: string; name?: string };
    issuetype?: { name?: string };
  };
};

export function fromJiraIssue(i: JiraIssue, siteUrl: string): ExtItem | null {
  const f = i.fields ?? {};
  if (!i.id || !f.resolutiondate || f.status?.statusCategory?.key !== "done") return null;
  const at = new Date(f.resolutiondate);
  if (Number.isNaN(at.getTime())) return null;
  return {
    key: `jira:issue:${i.id}:done:${f.resolutiondate.slice(0, 19)}`,
    kind: "shipped",
    title: clip(`Done ${i.key}: ${f.summary ?? "an issue"}`, 160)!,
    body: null,
    url: /^https:\/\/[a-z0-9-]+\.atlassian\.net$/i.test(siteUrl.replace(/\/$/, "")) ? `${siteUrl.replace(/\/$/, "")}/browse/${encodeURIComponent(i.key)}` : null,
    externalId: i.id,
    occurredAt: at,
    user: { id: f.assignee?.accountId ?? null, name: f.assignee?.displayName ?? null, email: f.assignee?.emailAddress?.toLowerCase() ?? null },
    meta: { identifier: i.key, project: f.project?.name ?? null, type: f.issuetype?.name ?? null },
  };
}

/** The Jira site id is in every issue's `self` URL: https://api.atlassian.com/ex/jira/<cloudId>/rest/... */
export const cloudIdFromSelf = (self: unknown): string | null => (typeof self === "string" ? (/\/ex\/jira\/([0-9a-f-]{36})\//.exec(self)?.[1] ?? null) : null);

const jiraBase = (cloudId: string) => `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3`;

export const jira: ProviderDef = {
  id: "jira",
  app: "atlassian",
  label: "Jira",
  description: "Issues moved to Done arrive as Shipped, credited to the assignee. Read-only.",
  oauth: {
    authorizeUrl: "https://auth.atlassian.com/authorize",
    tokenUrl: "https://auth.atlassian.com/oauth/token",
    scopes: ["read:jira-work", "read:jira-user", "manage:jira-webhook", "read:me", "offline_access"],
    scopeSeparator: " ",
    extraAuthorize: { audience: "api.atlassian.com", prompt: "consent" },
    tokenStyle: "body-json",
  },
  account: (t) => siteFor(t, "read:jira-work"),
  async *history(ctx: ConnCtx) {
    const siteUrl = ctx.extra.siteUrl ?? "";
    const jql = `statusCategory = Done AND resolved >= "${isoDay(ctx.since)}" ORDER BY resolved DESC`;
    let next: string | undefined;
    for (let page = 0; page < 20; page++) {
      const q = new URLSearchParams({ jql, fields: "summary,resolutiondate,status,assignee,project,issuetype", maxResults: "100" });
      if (next) q.set("nextPageToken", next);
      const r = await api<{ issues?: JiraIssue[]; nextPageToken?: string; isLast?: boolean }>(`${jiraBase(ctx.accountId)}/search/jql?${q}`, { headers: bearer(ctx.accessToken), label: "Jira" });
      yield (r.issues ?? []).map((i) => fromJiraIssue(i, siteUrl)).filter((x): x is ExtItem => x !== null);
      if (r.isLast !== false || !r.nextPageToken) break;
      next = r.nextPageToken;
    }
  },
  webhook: {
    async verify(raw, headers, _url, s) {
      if (!s.appSecret) return { kind: "reject", status: 404, reason: "Not configured" };
      const auth = headers.get("authorization") ?? "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : headers.get("x-atlassian-token") ?? "";
      if (!token || !verifyHs256Jwt(token, s.appSecret)) return { kind: "reject", status: 401, reason: "Bad signature" };
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return { kind: "reject", status: 400, reason: "Bad JSON" };
      }
      const issue = payload.issue as JiraIssue | undefined;
      const deliveryId = headers.get("x-atlassian-webhook-identifier") ?? `${issue?.id ?? "x"}-${payload.timestamp ?? Date.now()}`;
      return { kind: "ok", accountId: cloudIdFromSelf(issue?.self), deliveryId, payload };
    },
    async items(payloads, ctx) {
      return payloads.map((p) => fromJiraIssue(p.issue as JiraIssue, ctx.extra.siteUrl ?? "")).filter((x): x is ExtItem => x !== null);
    },
  },
  /** Dynamic webhooks for the site's projects (Jira allows `project IN (...)` filters), refreshed before 30 days. */
  async afterConnect(ctx) {
    const base = jiraBase(ctx.accountId);
    const ids = Array.isArray(ctx.config.webhookIds) ? (ctx.config.webhookIds as number[]) : [];
    if (ids.length) {
      await api(`${base}/webhook/refresh`, { method: "PUT", headers: bearer(ctx.accessToken, { "Content-Type": "application/json" }), body: JSON.stringify({ webhookIds: ids }), label: "Jira webhook refresh" });
      return { ...ctx.config, webhooksRefreshedAt: new Date().toISOString() };
    }
    const projects = await api<{ values?: { key: string }[] }>(`${base}/project/search?maxResults=50`, { headers: bearer(ctx.accessToken), label: "Jira" });
    const keys = (projects.values ?? []).map((p) => p.key).filter((k) => /^[A-Z][A-Z0-9_]{0,19}$/.test(k));
    if (!keys.length) return ctx.config;
    const r = await api<{ webhookRegistrationResult?: { createdWebhookId?: number }[] }>(`${base}/webhook`, {
      method: "POST",
      headers: bearer(ctx.accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({ url: `${ctx.origin}/api/webhooks/connect/jira`, webhooks: [{ events: ["jira:issue_updated"], jqlFilter: `project IN (${keys.join(",")})` }] }),
      label: "Jira webhook",
    });
    const created = (r.webhookRegistrationResult ?? []).map((x) => x.createdWebhookId).filter((x): x is number => typeof x === "number");
    return { ...ctx.config, webhookIds: created, webhooksRefreshedAt: new Date().toISOString() };
  },
  daily: { refreshWebhooks: true },
  setup: {
    consoleUrl: "https://developer.atlassian.com/console/myapps/",
    steps: [
      "Create an OAuth 2.0 integration in the Atlassian developer console (one app serves Jira and Confluence).",
      "Permissions: Jira API (read:jira-work, read:jira-user, manage:jira-webhook), Confluence API (read:confluence-content.summary, search:confluence), User identity API (read:me).",
      "Authorization: OAuth 2.0 (3LO) with the callback URL shown below (Jira and Confluence share it).",
      "Settings: copy the Client ID and Secret here. Jira webhooks are signed with that secret, so no separate webhook secret is needed.",
    ],
    needsWebhookSecret: false,
  },
};

// Confluence ---------------------------------------------------------------------------------------

export type ConfluenceResult = {
  content?: { id?: string; type?: string; title?: string; _links?: { webui?: string }; history?: { createdDate?: string; createdBy?: { accountId?: string; displayName?: string; email?: string } } };
  resultGlobalContainer?: { title?: string };
};

export function fromConfluencePage(r: ConfluenceResult, siteUrl: string): ExtItem | null {
  const c = r.content;
  if (!c?.id || c.type !== "page" || !c.history?.createdDate) return null;
  const at = new Date(c.history.createdDate);
  if (Number.isNaN(at.getTime())) return null;
  const base = siteUrl.replace(/\/$/, "");
  const by = c.history.createdBy;
  return {
    key: `confluence:page:${c.id}:created`,
    kind: "progress",
    title: clip(`Published "${c.title ?? "a page"}"`, 160)!,
    body: r.resultGlobalContainer?.title ? `In ${r.resultGlobalContainer.title}` : null,
    url: c._links?.webui && /^https:\/\/[a-z0-9-]+\.atlassian\.net$/i.test(base) ? `${base}/wiki${c._links.webui}` : null,
    externalId: c.id,
    occurredAt: at,
    user: { id: by?.accountId ?? null, name: by?.displayName ?? null, email: by?.email?.toLowerCase() ?? null },
    meta: { space: r.resultGlobalContainer?.title ?? null },
  };
}

export const confluence: ProviderDef = {
  id: "confluence",
  app: "atlassian",
  label: "Confluence",
  description: "New pages arrive as Progress (\"Published …\"), credited to the author. Synced daily and on Sync now. Read-only.",
  oauth: { ...jira.oauth!, scopes: ["read:confluence-content.summary", "search:confluence", "read:me", "offline_access"] },
  account: (t) => siteFor(t, "search:confluence"),
  async *history(ctx: ConnCtx) {
    const siteUrl = ctx.extra.siteUrl ?? "";
    const cql = `type=page AND created >= "${isoDay(ctx.since)}" ORDER BY created DESC`;
    for (let start = 0; start < 1000; start += 50) {
      const q = new URLSearchParams({ cql, limit: "50", start: String(start), expand: "content.history" });
      const r = await api<{ results?: ConfluenceResult[]; size?: number }>(`https://api.atlassian.com/ex/confluence/${ctx.accountId}/wiki/rest/api/search?${q}`, { headers: bearer(ctx.accessToken), label: "Confluence" });
      const rows = r.results ?? [];
      yield rows.map((x) => fromConfluencePage(x, siteUrl)).filter((x): x is ExtItem => x !== null);
      if (rows.length < 50) break;
    }
  },
  daily: { incremental: true },
  setup: jira.setup,
};
