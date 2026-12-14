/**
 * More connectors (Task 31) on the generic engine. Each turns finished work into activity, credited
 * to the person who did it; calendars turn time off into leave so check-in reminders skip those
 * days. All are read-only and sync daily (and on Sync now) unless noted.
 */
import { api, bearer, clip, isoDay } from "./http";
import type { ConnCtx, ExtItem, LeaveItem, ProviderDef } from "./types";

const day = (iso: string) => iso.slice(0, 10);
const validDate = (s: string | null | undefined): Date | null => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};
const httpsOnly = (u: string | null | undefined, host: RegExp) => (u && /^https:\/\//.test(u) && host.test(new URL(u).host) ? u : null);

// GitLab ---------------------------------------------------------------------------------------------

export type GitlabMr = { id: number; iid: number; title?: string; merged_at?: string | null; web_url?: string; author?: { id?: number; name?: string; username?: string }; references?: { full?: string } };

export function fromGitlabMr(m: GitlabMr): ExtItem | null {
  const at = validDate(m.merged_at);
  if (!m?.id || !at) return null;
  return {
    key: `gitlab:mr:${m.id}:merged`,
    kind: "shipped",
    title: clip(`Merged ${m.references?.full ?? `!${m.iid}`}: ${m.title ?? "a merge request"}`, 160)!,
    body: null,
    url: httpsOnly(m.web_url, /(^|\.)gitlab\.com$/),
    externalId: String(m.id),
    occurredAt: at,
    user: { id: m.author?.id ? String(m.author.id) : null, name: m.author?.name ?? m.author?.username ?? null, email: null },
    meta: {},
  };
}

const GL = "https://gitlab.com/api/v4";
export const gitlab: ProviderDef = {
  id: "gitlab",
  app: "gitlab",
  label: "GitLab",
  description: "Merged merge requests in projects you're a member of arrive as Shipped, credited to the author.",
  oauth: { authorizeUrl: "https://gitlab.com/oauth/authorize", tokenUrl: "https://gitlab.com/oauth/token", scopes: ["read_api", "read_user"], scopeSeparator: " ", tokenStyle: "body-form" },
  async account(t) {
    const u = await api<{ id: number; username: string; name?: string }>(`${GL}/user`, { headers: bearer(t.accessToken), label: "GitLab" });
    return { accountId: `gitlab-${u.id}`, accountName: `@${u.username}`, viewerId: String(u.id) };
  },
  async *history(ctx: ConnCtx) {
    const projects = await api<{ id: number }[]>(`${GL}/projects?membership=true&archived=false&simple=true&order_by=last_activity_at&per_page=30`, { headers: bearer(ctx.accessToken), label: "GitLab" });
    for (const p of projects) {
      for (let page = 1; page <= 5; page++) {
        const q = new URLSearchParams({ state: "merged", updated_after: ctx.since.toISOString(), per_page: "100", page: String(page) });
        const mrs = await api<GitlabMr[]>(`${GL}/projects/${p.id}/merge_requests?${q}`, { headers: bearer(ctx.accessToken), label: "GitLab" });
        yield mrs.map(fromGitlabMr).filter((x): x is ExtItem => x !== null && x.occurredAt >= ctx.since);
        if (mrs.length < 100) break;
      }
    }
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://gitlab.com/-/user_settings/applications", steps: ["In GitLab → Preferences → Applications, add an application named TrueZehn.", "Redirect URI: the callback URL below. Scopes: read_api and read_user. Confidential: yes.", "Copy the Application ID and Secret here."], needsWebhookSecret: false },
};

// Bitbucket ------------------------------------------------------------------------------------------

export type BitbucketPr = { id: number; title?: string; state?: string; updated_on?: string; author?: { uuid?: string; display_name?: string }; links?: { html?: { href?: string } } };

export function fromBitbucketPr(p: BitbucketPr, repo: string): ExtItem | null {
  const at = validDate(p.updated_on);
  if (!p?.id || p.state !== "MERGED" || !at) return null;
  return {
    key: `bitbucket:pr:${repo}:${p.id}:merged`,
    kind: "shipped",
    title: clip(`Merged ${repo}#${p.id}: ${p.title ?? "a pull request"}`, 160)!,
    body: null,
    url: httpsOnly(p.links?.html?.href, /^bitbucket\.org$/),
    externalId: `${repo}#${p.id}`,
    occurredAt: at,
    user: { id: p.author?.uuid ?? null, name: p.author?.display_name ?? null, email: null },
    meta: { repo },
  };
}

const BB = "https://api.bitbucket.org/2.0";
export const bitbucket: ProviderDef = {
  id: "bitbucket",
  app: "bitbucket",
  label: "Bitbucket",
  description: "Merged pull requests in the connected Bitbucket workspace arrive as Shipped, credited to the author.",
  oauth: { authorizeUrl: "https://bitbucket.org/site/oauth2/authorize", tokenUrl: "https://bitbucket.org/site/oauth2/access_token", scopes: [], tokenStyle: "basic-form" },
  async account(t) {
    const [me, ws] = await Promise.all([
      api<{ uuid: string; display_name?: string }>(`${BB}/user`, { headers: bearer(t.accessToken), label: "Bitbucket" }),
      api<{ values?: { workspace?: { slug?: string; name?: string } }[] }>(`${BB}/user/permissions/workspaces?pagelen=10`, { headers: bearer(t.accessToken), label: "Bitbucket" }),
    ]);
    const w = ws.values?.[0]?.workspace;
    if (!w?.slug) throw new Error("The Bitbucket account has no workspace.");
    return { accountId: w.slug, accountName: w.name ?? w.slug, viewerId: me.uuid };
  },
  async *history(ctx: ConnCtx) {
    const repos = await api<{ values?: { slug: string }[] }>(`${BB}/repositories/${encodeURIComponent(ctx.accountId)}?role=member&pagelen=50&sort=-updated_on`, { headers: bearer(ctx.accessToken), label: "Bitbucket" });
    for (const r of (repos.values ?? []).slice(0, 30)) {
      let url: string | undefined = `${BB}/repositories/${encodeURIComponent(ctx.accountId)}/${encodeURIComponent(r.slug)}/pullrequests?${new URLSearchParams({ state: "MERGED", pagelen: "50", q: `updated_on >= ${ctx.since.toISOString()}` })}`;
      for (let page = 0; url && page < 5; page++) {
        const res: { values?: BitbucketPr[]; next?: string } = await api<{ values?: BitbucketPr[]; next?: string }>(url, { headers: bearer(ctx.accessToken), label: "Bitbucket" });
        yield (res.values ?? []).map((p) => fromBitbucketPr(p, r.slug)).filter((x): x is ExtItem => x !== null);
        url = res.next && res.next.startsWith(`${BB}/`) ? res.next : undefined;
      }
    }
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://bitbucket.org/account/settings/", steps: ["In your Bitbucket workspace settings → OAuth consumers, add a consumer named TrueZehn.", "Callback URL: the callback URL below. Permissions: Account (read), Workspace membership (read), Repositories (read), Pull requests (read). This is a private consumer.", "Copy the Key (Client ID) and Secret here."], needsWebhookSecret: false },
};

// Azure DevOps (Microsoft Entra ID) ------------------------------------------------------------------

export type AdoPr = { pullRequestId: number; title?: string; status?: string; closedDate?: string; createdBy?: { id?: string; displayName?: string; uniqueName?: string }; repository?: { name?: string; project?: { name?: string } } };

export function fromAdoPr(p: AdoPr, org: string): ExtItem | null {
  const at = validDate(p.closedDate);
  if (!p?.pullRequestId || p.status !== "completed" || !at) return null;
  const project = p.repository?.project?.name ?? "";
  const repo = p.repository?.name ?? "";
  return {
    key: `azure-devops:pr:${org}:${p.pullRequestId}:completed`,
    kind: "shipped",
    title: clip(`Completed PR ${p.pullRequestId} in ${repo}: ${p.title ?? "a pull request"}`, 160)!,
    body: null,
    url: /^[A-Za-z0-9-]{1,50}$/.test(org) && project && repo ? `https://dev.azure.com/${org}/${encodeURIComponent(project)}/_git/${encodeURIComponent(repo)}/pullrequest/${p.pullRequestId}` : null,
    externalId: String(p.pullRequestId),
    occurredAt: at,
    user: { id: p.createdBy?.id ?? null, name: p.createdBy?.displayName ?? null, email: p.createdBy?.uniqueName?.includes("@") ? p.createdBy.uniqueName.toLowerCase() : null },
    meta: { repo, project },
  };
}

const MS_AUTH = { authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token", scopeSeparator: " ", tokenStyle: "body-form" as const };
const MS_SETUP = {
  consoleUrl: "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
  steps: [
    "In Microsoft Entra → App registrations, register TrueZehn (accounts in any organizational directory and personal Microsoft accounts).",
    "Authentication: add a Web platform with the callback URLs below.",
    "API permissions (delegated): Azure DevOps user_impersonation, Microsoft Graph Calendars.Read, User.Read and offline_access.",
    "Certificates & secrets: create a client secret. Copy the Application (client) ID and the secret value here.",
  ],
  needsWebhookSecret: false,
};

export const azureDevops: ProviderDef = {
  id: "azure-devops",
  app: "microsoft",
  label: "Azure DevOps",
  description: "Completed pull requests in the connected Azure DevOps organization arrive as Shipped, credited to the author.",
  oauth: { ...MS_AUTH, scopes: ["499b84ac-1321-427f-aa17-267ca6975798/user_impersonation", "offline_access"] },
  async account(t) {
    const me = await api<{ id: string; displayName?: string }>("https://app.vssps.visualstudio.com/_apis/profile/profiles/me?api-version=7.1", { headers: bearer(t.accessToken), label: "Azure DevOps" });
    const orgs = await api<{ value?: { accountName: string }[] }>(`https://app.vssps.visualstudio.com/_apis/accounts?memberId=${encodeURIComponent(me.id)}&api-version=7.1`, { headers: bearer(t.accessToken), label: "Azure DevOps" });
    const org = orgs.value?.[0]?.accountName;
    if (!org) throw new Error("The Microsoft account isn't in an Azure DevOps organization.");
    return { accountId: org, accountName: org, viewerId: me.id };
  },
  async *history(ctx: ConnCtx) {
    for (let skip = 0; skip < 1000; skip += 100) {
      const q = new URLSearchParams({ "searchCriteria.status": "completed", "searchCriteria.minTime": ctx.since.toISOString(), "searchCriteria.queryTimeRangeType": "closed", $top: "100", $skip: String(skip), "api-version": "7.1" });
      const r = await api<{ value?: AdoPr[] }>(`https://dev.azure.com/${encodeURIComponent(ctx.accountId)}/_apis/git/pullrequests?${q}`, { headers: bearer(ctx.accessToken), label: "Azure DevOps" });
      const rows = r.value ?? [];
      yield rows.map((p) => fromAdoPr(p, ctx.accountId)).filter((x): x is ExtItem => x !== null);
      if (rows.length < 100) break;
    }
  },
  daily: { incremental: true },
  setup: MS_SETUP,
};

// Trello (API key + user token) ------------------------------------------------------------------------

export type TrelloAction = { id: string; date?: string; type?: string; memberCreator?: { id?: string; fullName?: string }; data?: { card?: { id?: string; name?: string; shortLink?: string }; listAfter?: { name?: string }; board?: { name?: string } } };
const DONE_LIST = /\b(done|complete|completed|shipped|released|finished)\b/i;

export function fromTrelloAction(a: TrelloAction): ExtItem | null {
  const at = validDate(a.date);
  const card = a.data?.card;
  if (!a?.id || a.type !== "updateCard" || !at || !card?.id || !DONE_LIST.test(a.data?.listAfter?.name ?? "")) return null;
  return {
    key: `trello:card:${card.id}:done:${a.id}`,
    kind: "shipped",
    title: clip(`Done: ${card.name ?? "a card"}`, 160)!,
    body: a.data?.board?.name ? `On ${a.data.board.name}` : null,
    url: card.shortLink && /^[A-Za-z0-9]{6,12}$/.test(card.shortLink) ? `https://trello.com/c/${card.shortLink}` : null,
    externalId: card.id,
    occurredAt: at,
    user: { id: a.memberCreator?.id ?? null, name: a.memberCreator?.fullName ?? null, email: null },
    meta: { board: a.data?.board?.name ?? null },
  };
}

const TR = "https://api.trello.com/1";
const trelloQ = (ctx: { accessToken: string; extra: Record<string, string> }, more: Record<string, string> = {}) => new URLSearchParams({ key: ctx.extra.key ?? "", token: ctx.accessToken, ...more });
export const trello: ProviderDef = {
  id: "trello",
  app: "trello",
  label: "Trello",
  description: "Cards moved to a Done (or Complete, Shipped, Released) list arrive as Shipped, credited to whoever moved them.",
  token: { fields: [{ name: "token", label: "Trello token", secret: true }], help: "Open the authorize link, allow read access, and paste the token Trello shows.", authorizeLink: (key) => `https://trello.com/1/authorize?${new URLSearchParams({ expiration: "never", name: "TrueZehn", scope: "read", response_type: "token", key })}` },
  async account(t, _res, extra) {
    const me = await api<{ id: string; fullName?: string; username?: string }>(`${TR}/members/me?${trelloQ({ accessToken: t.accessToken, extra: extra ?? {} }, { fields: "id,fullName,username" })}`, { label: "Trello" });
    return { accountId: `trello-${me.id}`, accountName: me.fullName ?? me.username ?? "Trello", viewerId: me.id };
  },
  async *history(ctx: ConnCtx) {
    const boards = await api<{ id: string }[]>(`${TR}/members/me/boards?${trelloQ(ctx, { filter: "open", fields: "id" })}`, { label: "Trello" });
    for (const b of boards.slice(0, 30)) {
      const actions = await api<TrelloAction[]>(`${TR}/boards/${b.id}/actions?${trelloQ(ctx, { filter: "updateCard:idList", since: ctx.since.toISOString(), limit: "1000" })}`, { label: "Trello" });
      yield actions.map(fromTrelloAction).filter((x): x is ExtItem => x !== null);
    }
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://trello.com/power-ups/admin", steps: ["In Trello's Power-Up admin, create a Power-Up (or integration) named TrueZehn and generate an API key.", "Add this site's address to the key's allowed origins.", "Paste the API key here (no secret needed). People then authorize with a read-only token."], needsWebhookSecret: false, secretOptional: true },
};

// Shortcut (API token) -------------------------------------------------------------------------------

export type ShortcutStory = { id: number; name?: string; completed_at?: string | null; completed?: boolean; owner_ids?: string[]; app_url?: string };

export function fromShortcutStory(s: ShortcutStory, members: Map<string, { name: string | null; email: string | null }>): ExtItem | null {
  const at = validDate(s.completed_at);
  if (!s?.id || !at) return null;
  const owner = s.owner_ids?.[0] ?? null;
  const m = owner ? members.get(owner) : undefined;
  return {
    key: `shortcut:story:${s.id}:completed:${day(s.completed_at!)}`,
    kind: "shipped",
    title: clip(`Completed sc-${s.id}: ${s.name ?? "a story"}`, 160)!,
    body: null,
    url: httpsOnly(s.app_url, /^app\.shortcut\.com$/),
    externalId: String(s.id),
    occurredAt: at,
    user: { id: owner, name: m?.name ?? null, email: m?.email ?? null },
    meta: {},
  };
}

const SC = "https://api.app.shortcut.com/api/v3";
const scHeaders = (token: string) => ({ "Shortcut-Token": token, "Content-Type": "application/json", Accept: "application/json" });
export const shortcut: ProviderDef = {
  id: "shortcut",
  app: null,
  label: "Shortcut",
  description: "Completed stories arrive as Shipped, credited to the first owner.",
  token: { fields: [{ name: "token", label: "Shortcut API token", secret: true }], help: "In Shortcut, open Settings → API Tokens, generate a token for TrueZehn and paste it here. It reads with your access." },
  async account(t) {
    const me = await api<{ id: string; profile?: { name?: string }; workspace2?: { url_slug?: string } }>(`${SC}/member`, { headers: scHeaders(t.accessToken), label: "Shortcut" });
    const slug = me.workspace2?.url_slug ?? "shortcut";
    return { accountId: `shortcut-${slug}`, accountName: slug, viewerId: me.id };
  },
  async *history(ctx: ConnCtx) {
    const members = await api<{ id: string; profile?: { name?: string; email_address?: string } }[]>(`${SC}/members`, { headers: scHeaders(ctx.accessToken), label: "Shortcut" });
    const map = new Map(members.map((m) => [m.id, { name: m.profile?.name ?? null, email: m.profile?.email_address?.toLowerCase() ?? null }]));
    const stories = await api<ShortcutStory[]>(`${SC}/stories/search`, { method: "POST", headers: scHeaders(ctx.accessToken), body: JSON.stringify({ completed_at_start: ctx.since.toISOString(), archived: false }), label: "Shortcut" });
    yield stories.map((s) => fromShortcutStory(s, map)).filter((x): x is ExtItem => x !== null);
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://app.shortcut.com/settings/account/api-tokens", steps: ["No app needed: a workspace admin pastes a Shortcut API token on the Integrations page."], needsWebhookSecret: false },
};

// monday.com (API token) -----------------------------------------------------------------------------

export type MondayItem = { id: string; name?: string; updated_at?: string; url?: string; creator?: { id?: string | number; name?: string; email?: string } | null; board?: { name?: string } };

export function fromMondayItem(i: MondayItem): ExtItem | null {
  const at = validDate(i.updated_at);
  if (!i?.id || !at) return null;
  return {
    key: `monday:item:${i.id}:done`,
    kind: "shipped",
    title: clip(`Done: ${i.name ?? "an item"}`, 160)!,
    body: i.board?.name ? `On ${i.board.name}` : null,
    url: httpsOnly(i.url, /\.monday\.com$/),
    externalId: i.id,
    occurredAt: at,
    user: { id: i.creator?.id ? String(i.creator.id) : null, name: i.creator?.name ?? null, email: i.creator?.email?.toLowerCase() ?? null },
    meta: { board: i.board?.name ?? null },
  };
}

const mondayQuery = (token: string, query: string) => api<{ data?: Record<string, unknown>; errors?: unknown[] }>("https://api.monday.com/v2", { method: "POST", headers: { Authorization: token, "Content-Type": "application/json", "API-Version": "2024-10" }, body: JSON.stringify({ query }), label: "monday.com" });
export const monday: ProviderDef = {
  id: "monday",
  app: null,
  label: "monday.com",
  description: "Items whose Status is Done (the default Status column) arrive as Shipped. Free monday.com plans include API access.",
  token: { fields: [{ name: "token", label: "monday.com API token", secret: true }], help: "In monday.com, open your avatar → Developers → My access tokens, copy the token and paste it here." },
  async account(t) {
    const r = await mondayQuery(t.accessToken, "query { me { id name account { id name } } }");
    const me = r.data?.me as { id?: string | number; account?: { id?: string | number; name?: string } } | undefined;
    if (!me?.account?.id) throw new Error("monday.com didn't accept that token.");
    return { accountId: `monday-${me.account.id}`, accountName: me.account.name ?? "monday.com", viewerId: me.id ? String(me.id) : null };
  },
  async *history(ctx: ConnCtx) {
    const r = await mondayQuery(ctx.accessToken, `query { boards(limit: 20, state: active) { name items_page(limit: 100, query_params: { rules: [{ column_id: "status", compare_value: ["Done"], operator: contains_text }] }) { items { id name updated_at url creator { id name email } } } } }`);
    const boards = (r.data?.boards as { name?: string; items_page?: { items?: MondayItem[] } }[] | undefined) ?? [];
    yield boards.flatMap((b) => (b.items_page?.items ?? []).map((i) => fromMondayItem({ ...i, board: { name: b.name } }))).filter((x): x is ExtItem => x !== null && x.occurredAt >= ctx.since);
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://developer.monday.com/apps/manage", steps: ["No app needed: a workspace admin pastes a monday.com API token on the Integrations page."], needsWebhookSecret: false },
};

// Bugsnag (personal auth token) ----------------------------------------------------------------------

export type BugsnagError = { id: string; error_class?: string; message?: string; status?: string; last_seen?: string; context?: string };

export function fromBugsnagError(e: BugsnagError, project: string): ExtItem | null {
  const at = validDate(e.last_seen);
  if (!e?.id || e.status !== "fixed" || !at) return null;
  return {
    key: `bugsnag:error:${e.id}:fixed:${day(e.last_seen!)}`,
    kind: "progress",
    title: clip(`Fixed ${e.error_class ?? "an error"} in ${project}`, 160)!,
    body: clip(e.message, 500),
    url: null,
    externalId: e.id,
    occurredAt: at,
    user: { id: null, name: null, email: null },
    meta: { project },
  };
}

const BS = "https://api.bugsnag.com";
const bsHeaders = (t: string) => ({ Authorization: `token ${t}`, "X-Version": "2", Accept: "application/json" });
export const bugsnag: ProviderDef = {
  id: "bugsnag",
  app: null,
  label: "Bugsnag",
  description: "Errors marked Fixed arrive as Progress (\"Fixed TypeError in web\"), so fixes show up next to shipped work.",
  token: { fields: [{ name: "token", label: "Bugsnag personal auth token", secret: true }], help: "In Bugsnag, open Settings → My account → Personal auth tokens, create one and paste it here." },
  async account(t) {
    const orgs = await api<{ id: string; name: string }[]>(`${BS}/user/organizations`, { headers: bsHeaders(t.accessToken), label: "Bugsnag" });
    if (!orgs[0]) throw new Error("The Bugsnag account has no organization.");
    return { accountId: orgs[0].id, accountName: orgs[0].name, viewerId: null };
  },
  async *history(ctx: ConnCtx) {
    const projects = await api<{ id: string; name: string }[]>(`${BS}/organizations/${encodeURIComponent(ctx.accountId)}/projects?per_page=50`, { headers: bsHeaders(ctx.accessToken), label: "Bugsnag" });
    for (const p of projects.slice(0, 20)) {
      const q = "filters[error.status][][type]=eq&filters[error.status][][value]=fixed&sort=last_seen&direction=desc&per_page=100";
      const errors = await api<BugsnagError[]>(`${BS}/projects/${encodeURIComponent(p.id)}/errors?${q}`, { headers: bsHeaders(ctx.accessToken), label: "Bugsnag" });
      yield errors.map((e) => fromBugsnagError(e, p.name)).filter((x): x is ExtItem => x !== null && x.occurredAt >= ctx.since);
    }
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://app.bugsnag.com/settings/my-account", steps: ["No app needed: a workspace admin pastes a Bugsnag personal auth token on the Integrations page."], needsWebhookSecret: false },
};

// Zoom -----------------------------------------------------------------------------------------------

export type ZoomRecording = { uuid: string; topic?: string; start_time?: string; share_url?: string };

export function fromZoomRecording(r: ZoomRecording, hostId: string | null): ExtItem | null {
  const at = validDate(r.start_time);
  if (!r?.uuid || !at) return null;
  return {
    key: `zoom:recording:${r.uuid}`,
    kind: "progress",
    title: clip(`Recorded "${r.topic ?? "a meeting"}"`, 160)!,
    body: null,
    url: httpsOnly(r.share_url, /(^|\.)zoom\.us$/),
    externalId: r.uuid,
    occurredAt: at,
    user: { id: hostId, name: null, email: null },
    meta: {},
  };
}

export const zoom: ProviderDef = {
  id: "zoom",
  app: "zoom",
  label: "Zoom",
  description: "Cloud recordings of the connected person's meetings arrive as Progress with a share link, so meeting outcomes can be found later.",
  oauth: { authorizeUrl: "https://zoom.us/oauth/authorize", tokenUrl: "https://zoom.us/oauth/token", scopes: [], tokenStyle: "basic-form" },
  async account(t) {
    const me = await api<{ id: string; email?: string; first_name?: string; last_name?: string; account_id?: string }>("https://api.zoom.us/v2/users/me", { headers: bearer(t.accessToken), label: "Zoom" });
    return { accountId: me.account_id ?? `zoom-${me.id}`, accountName: me.email ?? "Zoom", viewerId: me.id };
  },
  async *history(ctx: ConnCtx) {
    const me = await api<{ id: string }>("https://api.zoom.us/v2/users/me", { headers: bearer(ctx.accessToken), label: "Zoom" });
    // Zoom lists recordings at most a month at a time.
    for (let end = new Date(); end > ctx.since; end = new Date(end.getTime() - 30 * 86_400_000)) {
      const from = new Date(Math.max(ctx.since.getTime(), end.getTime() - 30 * 86_400_000));
      const r = await api<{ meetings?: ZoomRecording[] }>(`https://api.zoom.us/v2/users/me/recordings?${new URLSearchParams({ from: isoDay(from), to: isoDay(end), page_size: "300" })}`, { headers: bearer(ctx.accessToken), label: "Zoom" });
      yield (r.meetings ?? []).map((m) => fromZoomRecording(m, me.id)).filter((x): x is ExtItem => x !== null);
    }
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://marketplace.zoom.us/develop/create", steps: ["In the Zoom App Marketplace, create a General app (user-managed, OAuth).", "Redirect URL and allow list: the callback URL below. Scopes: cloud_recording:read:list_user_recordings and user:read:user.", "Copy the Client ID and Client Secret here."], needsWebhookSecret: false },
};

// Calendars: time off becomes leave ---------------------------------------------------------------------

const OOO = /\b(ooo|out of (the )?office|vacation|holiday|annual leave|leave|pto|time off|off sick|sick day)\b/i;

/** Inclusive last day of an all-day or timed event whose `end` is exclusive (calendar convention). */
export function lastDay(endIso: string, allDay: boolean): string {
  if (!allDay) return day(endIso);
  const d = new Date(`${day(endIso)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export type GoogleEvent = { id: string; status?: string; summary?: string; eventType?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } };

/** Out-of-office events, or all-day events titled like time off. Cancelled events are ignored. */
export function googleLeave(e: GoogleEvent): LeaveItem | null {
  if (!e?.id || e.status === "cancelled") return null;
  const allDay = Boolean(e.start?.date);
  const start = e.start?.date ?? e.start?.dateTime;
  const end = e.end?.date ?? e.end?.dateTime;
  if (!start || !end) return null;
  if (e.eventType !== "outOfOffice" && !(allDay && OOO.test(e.summary ?? ""))) return null;
  const endsOn = lastDay(end, allDay);
  const startsOn = day(start);
  return { externalId: e.id, startsOn, endsOn: endsOn < startsOn ? startsOn : endsOn, note: clip(e.summary || "Out of office", 120)! };
}

export const googleCalendar: ProviderDef = {
  id: "google-calendar",
  app: "google",
  label: "Google Calendar",
  personal: true,
  description: "Your out-of-office and all-day time-off events become time off in TrueZehn, so check-in reminders and the brief skip those days. Nothing else is read.",
  oauth: { authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token", scopes: ["https://www.googleapis.com/auth/calendar.events.readonly"], scopeSeparator: " ", extraAuthorize: { access_type: "offline", prompt: "consent" }, tokenStyle: "body-form" },
  async account(t) {
    const cal = await api<{ id: string; summary?: string }>("https://www.googleapis.com/calendar/v3/calendars/primary", { headers: bearer(t.accessToken), label: "Google Calendar" });
    return { accountId: cal.id, accountName: cal.summary ?? cal.id, viewerId: null };
  },
  async *history() {},
  async leave(ctx) {
    const out: LeaveItem[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < 5; page++) {
      const q = new URLSearchParams({ timeMin: new Date(Date.now() - 30 * 86_400_000).toISOString(), timeMax: new Date(Date.now() + 180 * 86_400_000).toISOString(), singleEvents: "true", maxResults: "250", orderBy: "startTime" });
      if (pageToken) q.set("pageToken", pageToken);
      const r = await api<{ items?: GoogleEvent[]; nextPageToken?: string }>(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: bearer(ctx.accessToken), label: "Google Calendar" });
      for (const e of r.items ?? []) {
        const l = googleLeave(e);
        if (l) out.push(l);
      }
      if (!r.nextPageToken) break;
      pageToken = r.nextPageToken;
    }
    return out;
  },
  daily: { incremental: true },
  setup: { consoleUrl: "https://console.cloud.google.com/apis/credentials", steps: ["In Google Cloud, enable the Google Calendar API and configure the OAuth consent screen (add the scope calendar.events.readonly; add people as test users until the app is verified).", "Create an OAuth client ID (Web application) with the callback URL below.", "Copy the Client ID and Client secret here."], needsWebhookSecret: false },
};

export type OutlookEvent = { id: string; subject?: string; showAs?: string; isAllDay?: boolean; isCancelled?: boolean; start?: { dateTime?: string }; end?: { dateTime?: string } };

export function outlookLeave(e: OutlookEvent): LeaveItem | null {
  if (!e?.id || e.isCancelled || !e.start?.dateTime || !e.end?.dateTime) return null;
  if (e.showAs !== "oof" && !(e.isAllDay && OOO.test(e.subject ?? ""))) return null;
  const startsOn = day(e.start.dateTime);
  const endsOn = lastDay(e.end.dateTime, Boolean(e.isAllDay));
  return { externalId: e.id.slice(0, 200), startsOn, endsOn: endsOn < startsOn ? startsOn : endsOn, note: clip(e.subject || "Out of office", 120)! };
}

export const outlookCalendar: ProviderDef = {
  id: "outlook-calendar",
  app: "microsoft",
  label: "Outlook Calendar",
  personal: true,
  description: "Your Outlook events shown as Out of office (and all-day time-off events) become time off in TrueZehn, so check-in reminders skip those days. Nothing else is read.",
  oauth: { ...MS_AUTH, scopes: ["offline_access", "User.Read", "Calendars.Read"] },
  async account(t) {
    const me = await api<{ id: string; displayName?: string; mail?: string; userPrincipalName?: string }>("https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName", { headers: bearer(t.accessToken), label: "Outlook" });
    return { accountId: `outlook-${me.id}`, accountName: me.mail ?? me.userPrincipalName ?? me.displayName ?? "Outlook", viewerId: null };
  },
  async *history() {},
  async leave(ctx) {
    const out: LeaveItem[] = [];
    let url: string | undefined = `https://graph.microsoft.com/v1.0/me/calendarView?${new URLSearchParams({ startDateTime: new Date(Date.now() - 30 * 86_400_000).toISOString(), endDateTime: new Date(Date.now() + 180 * 86_400_000).toISOString(), $select: "id,subject,showAs,isAllDay,isCancelled,start,end", $top: "200" })}`;
    for (let page = 0; url && page < 5; page++) {
      const r: { value?: OutlookEvent[]; "@odata.nextLink"?: string } = await api<{ value?: OutlookEvent[]; "@odata.nextLink"?: string }>(url, { headers: bearer(ctx.accessToken, { Prefer: 'outlook.timezone="UTC"' }), label: "Outlook" });
      for (const e of r.value ?? []) {
        const l = outlookLeave(e);
        if (l) out.push(l);
      }
      const next = r["@odata.nextLink"];
      url = next && next.startsWith("https://graph.microsoft.com/") ? next : undefined;
    }
    return out;
  },
  daily: { incremental: true },
  setup: MS_SETUP,
};
