/**
 * Asana (Task 30). Completed tasks become Shipped, credited to the assignee. Webhooks are per
 * project: Asana first sends a handshake with X-Hook-Secret, which TrueZehn accepts only while it is
 * creating that webhook, stores, and then uses to check every X-Hook-Signature. Events carry task
 * ids only, so the flush reads each task.
 */
import { api, bearer, clip, hexEqual, hmacHex } from "./http";
import type { ConnCtx, ExtItem, ProviderDef } from "./types";

const BASE = "https://app.asana.com/api/1.0";
const TASK_FIELDS = "gid,name,notes,completed,completed_at,permalink_url,assignee.gid,assignee.name,assignee.email,projects.name";

export type AsanaTask = { gid: string; name?: string; notes?: string; completed?: boolean; completed_at?: string | null; permalink_url?: string; assignee?: { gid?: string; name?: string; email?: string } | null; projects?: { name?: string }[] };

export function fromAsanaTask(t: AsanaTask): ExtItem | null {
  if (!t?.gid || !t.completed || !t.completed_at) return null;
  const at = new Date(t.completed_at);
  if (Number.isNaN(at.getTime())) return null;
  return {
    key: `asana:task:${t.gid}:completed:${t.completed_at.slice(0, 19)}`,
    kind: "shipped",
    title: clip(`Completed "${t.name ?? "a task"}"`, 160)!,
    body: clip(t.notes, 1000),
    url: t.permalink_url && /^https:\/\/app\.asana\.com\//.test(t.permalink_url) ? t.permalink_url : null,
    externalId: t.gid,
    occurredAt: at,
    user: { id: t.assignee?.gid ?? null, name: t.assignee?.name ?? null, email: t.assignee?.email?.toLowerCase() ?? null },
    meta: { project: t.projects?.[0]?.name ?? null },
  };
}

/** Webhook secrets are stored per connection and project: `?c=<connection>&p=<project>` on the target URL. */
export function asanaHookKey(url: URL): string | null {
  const c = url.searchParams.get("c") ?? "";
  const p = url.searchParams.get("p") ?? "";
  return /^[0-9a-f-]{36}$/.test(c) && /^\d{1,20}$/.test(p) ? `asana/${c}/${p}` : null;
}

export const asana: ProviderDef = {
  id: "asana",
  app: "asana",
  label: "Asana",
  description: "Completed tasks arrive as Shipped, credited to the assignee. Read-only.",
  oauth: { authorizeUrl: "https://app.asana.com/-/oauth_authorize", tokenUrl: "https://app.asana.com/-/oauth_token", scopes: [], tokenStyle: "body-form" },
  async account(t) {
    const me = await api<{ data: { gid: string; name?: string; workspaces?: { gid: string; name: string }[] } }>(`${BASE}/users/me?opt_fields=gid,name,workspaces.name`, { headers: bearer(t.accessToken), label: "Asana" });
    const ws = me.data.workspaces?.[0];
    if (!ws) throw new Error("The Asana account has no workspace.");
    return { accountId: ws.gid, accountName: ws.name, viewerId: me.data.gid };
  },
  async *history(ctx: ConnCtx) {
    const projects = await api<{ data: { gid: string }[] }>(`${BASE}/workspaces/${ctx.accountId}/projects?archived=false&limit=30&opt_fields=gid`, { headers: bearer(ctx.accessToken), label: "Asana" });
    for (const p of projects.data) {
      let offset: string | undefined;
      for (let page = 0; page < 10; page++) {
        const q = new URLSearchParams({ completed_since: ctx.since.toISOString(), opt_fields: TASK_FIELDS, limit: "100" });
        if (offset) q.set("offset", offset);
        const r = await api<{ data: AsanaTask[]; next_page?: { offset?: string } | null }>(`${BASE}/projects/${p.gid}/tasks?${q}`, { headers: bearer(ctx.accessToken), label: "Asana" });
        yield r.data.map(fromAsanaTask).filter((x): x is ExtItem => x !== null && x.occurredAt >= ctx.since);
        if (!r.next_page?.offset) break;
        offset = r.next_page.offset;
      }
    }
  },
  webhook: {
    async verify(raw, headers, url, s) {
      const key = asanaHookKey(url);
      if (!key) return { kind: "reject", status: 404, reason: "Unknown webhook" };
      const handshake = headers.get("x-hook-secret");
      if (handshake) {
        // Accepted only while TrueZehn is creating this webhook and no secret exists yet.
        if (!/^[A-Za-z0-9]{16,128}$/.test(handshake) || !(await s.saveHandshake(key, handshake))) return { kind: "reject", status: 403, reason: "Unexpected handshake" };
        return { kind: "handshake", respond: new Response(null, { status: 204, headers: { "X-Hook-Secret": handshake } }) };
      }
      const secret = await s.connectionSecret(key);
      if (!secret) return { kind: "reject", status: 404, reason: "Unknown webhook" };
      if (!hexEqual(hmacHex(secret, raw), headers.get("x-hook-signature") ?? "")) return { kind: "reject", status: 401, reason: "Bad signature" };
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return { kind: "reject", status: 400, reason: "Bad JSON" };
      }
      return { kind: "ok", accountId: `conn:${url.searchParams.get("c")}`, deliveryId: hmacHex("asana", raw).slice(0, 32), payload };
    },
    async items(payloads, ctx) {
      const gids = new Set<string>();
      for (const p of payloads) for (const e of (p.events as { resource?: { gid?: string; resource_type?: string } }[] | undefined) ?? []) if (e.resource?.resource_type === "task" && e.resource.gid && /^\d+$/.test(e.resource.gid)) gids.add(e.resource.gid);
      const out: ExtItem[] = [];
      for (const gid of [...gids].slice(0, 100)) {
        const t = await api<{ data: AsanaTask }>(`${BASE}/tasks/${gid}?opt_fields=${TASK_FIELDS}`, { headers: bearer(ctx.accessToken), label: "Asana" }).catch(() => null);
        const item = t ? fromAsanaTask(t.data) : null;
        if (item) out.push(item);
      }
      return out;
    },
  },
  /** One webhook per project (up to 10), filtered to tasks whose completion changed. */
  async afterConnect(ctx) {
    if (Array.isArray(ctx.config.webhookIds) && (ctx.config.webhookIds as string[]).length) return ctx.config;
    const projects = await api<{ data: { gid: string }[] }>(`${BASE}/workspaces/${ctx.accountId}/projects?archived=false&limit=10&opt_fields=gid`, { headers: bearer(ctx.accessToken), label: "Asana" });
    const ids: string[] = [];
    for (const p of projects.data) {
      await ctx.expectHandshake(`asana/${ctx.connectionId}/${p.gid}`);
      const r = await api<{ data: { gid: string } }>(`${BASE}/webhooks`, {
        method: "POST",
        headers: bearer(ctx.accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ data: { resource: p.gid, target: `${ctx.origin}/api/webhooks/connect/asana?c=${ctx.connectionId}&p=${p.gid}`, filters: [{ resource_type: "task", action: "changed", fields: ["completed"] }] } }),
        label: "Asana webhook",
      }).catch(() => null);
      if (r?.data.gid) ids.push(r.data.gid);
    }
    return { ...ctx.config, webhookIds: ids };
  },
  setup: {
    consoleUrl: "https://app.asana.com/0/my-apps",
    steps: [
      "In Asana's developer console, create an app and open OAuth.",
      "Add the redirect URL shown below. Permissions: read tasks, projects, users and workspaces, and manage webhooks (or Full permissions).",
      "Copy the Client ID and Client Secret here. Webhook secrets are exchanged automatically per project.",
    ],
    needsWebhookSecret: false,
  },
};
