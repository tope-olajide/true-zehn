/**
 * Notion (Task 30): new pages arrive as Progress ("Wrote …"); recaps export to a Notion page
 * (FR-062). Integration webhooks: Notion first posts a verification_token (no signature), which the
 * owner pastes back into Notion; every later event carries X-Notion-Signature = sha256 HMAC of the
 * body with that token. Events carry page ids only, so the flush reads each page.
 */
import { api, bearer, clip, hexEqual, hmacHex } from "./http";
import type { ConnCtx, ExtItem, ProviderDef } from "./types";

const BASE = "https://api.notion.com/v1";
const VERSION = "2022-06-28";
const headers = (token: string, extra: Record<string, string> = {}) => bearer(token, { "Notion-Version": VERSION, ...extra });

export type NotionPage = { object?: string; id: string; created_time?: string; url?: string; created_by?: { id?: string }; in_trash?: boolean; archived?: boolean; properties?: Record<string, { type?: string; title?: { plain_text?: string }[] }> };

export function notionTitle(p: NotionPage): string {
  for (const prop of Object.values(p.properties ?? {})) if (prop?.type === "title") return (prop.title ?? []).map((t) => t.plain_text ?? "").join("").trim();
  return "";
}

export function fromNotionPage(p: NotionPage): ExtItem | null {
  if (p?.object !== "page" || !p.id || !p.created_time || p.in_trash || p.archived) return null;
  const at = new Date(p.created_time);
  if (Number.isNaN(at.getTime())) return null;
  return {
    key: `notion:page:${p.id}:created`,
    kind: "progress",
    title: clip(`Wrote "${notionTitle(p) || "Untitled"}"`, 160)!,
    body: null,
    url: p.url && /^https:\/\/(www\.)?notion\.so\//.test(p.url) ? p.url : null,
    externalId: p.id,
    occurredAt: at,
    user: { id: p.created_by?.id ?? null, name: null, email: null },
    meta: {},
  };
}

export const NOTION_TOKEN_KEY = "notion/verification-token";

export const notion: ProviderDef = {
  id: "notion",
  app: "notion",
  label: "Notion",
  description: "New pages shared with TrueZehn arrive as Progress, and recaps can be exported to a Notion page. Reads only the pages you share with it.",
  oauth: { authorizeUrl: "https://api.notion.com/v1/oauth/authorize", tokenUrl: "https://api.notion.com/v1/oauth/token", scopes: [], extraAuthorize: { owner: "user" }, tokenStyle: "basic-json" },
  async account(_t, res) {
    const owner = (res.owner as { user?: { id?: string } } | undefined)?.user;
    const id = typeof res.workspace_id === "string" ? res.workspace_id : null;
    if (!id) throw new Error("Notion didn't say which workspace was connected.");
    return { accountId: id, accountName: typeof res.workspace_name === "string" ? res.workspace_name : "Notion", viewerId: owner?.id ?? null };
  },
  async *history(ctx: ConnCtx) {
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const r = await api<{ results: NotionPage[]; has_more?: boolean; next_cursor?: string | null }>(`${BASE}/search`, {
        method: "POST",
        headers: headers(ctx.accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ filter: { property: "object", value: "page" }, sort: { direction: "descending", timestamp: "last_edited_time" }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
        label: "Notion",
      });
      yield r.results.map(fromNotionPage).filter((x): x is ExtItem => x !== null && x.occurredAt >= ctx.since);
      if (!r.has_more || !r.next_cursor) break;
      cursor = r.next_cursor;
    }
  },
  webhook: {
    async verify(raw, hdrs, _url, s) {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return { kind: "reject", status: 400, reason: "Bad JSON" };
      }
      if (typeof payload.verification_token === "string" && Object.keys(payload).length === 1) {
        // Notion signs this request with the token itself, so a signature header may be present.
        // Kept only if no token is stored yet (a resend of the same token is fine); the owner pastes
        // it into Notion to activate the subscription.
        const vt = payload.verification_token;
        if (!/^secret_[A-Za-z0-9_-]{20,}$/.test(vt)) return { kind: "reject", status: 403, reason: "Unexpected verification" };
        const stored = await s.connectionSecret(NOTION_TOKEN_KEY);
        if (stored !== vt && !(await s.saveHandshake(NOTION_TOKEN_KEY, vt))) return { kind: "reject", status: 403, reason: "Unexpected verification" };
        return { kind: "handshake", respond: new Response(null, { status: 200 }) };
      }
      const token = await s.connectionSecret(NOTION_TOKEN_KEY);
      if (!token) return { kind: "reject", status: 404, reason: "Not configured" };
      const sig = (hdrs.get("x-notion-signature") ?? "").replace(/^sha256=/, "");
      if (!hexEqual(hmacHex(token, raw), sig)) return { kind: "reject", status: 401, reason: "Bad signature" };
      const id = typeof payload.id === "string" && /^[0-9a-f-]{36}$/i.test(payload.id) ? payload.id : hmacHex("notion", raw).slice(0, 32);
      return { kind: "ok", accountId: typeof payload.workspace_id === "string" ? payload.workspace_id : null, deliveryId: id, payload };
    },
    async items(payloads, ctx) {
      const ids = new Set<string>();
      for (const p of payloads) {
        const e = p.entity as { id?: string; type?: string } | undefined;
        if (p.type === "page.created" && e?.type === "page" && e.id && /^[0-9a-f-]{32,36}$/i.test(e.id)) ids.add(e.id);
      }
      const out: ExtItem[] = [];
      for (const id of [...ids].slice(0, 50)) {
        const page = await api<NotionPage>(`${BASE}/pages/${id}`, { headers: headers(ctx.accessToken), label: "Notion" }).catch(() => null);
        const item = page ? fromNotionPage(page) : null;
        if (item) out.push(item);
      }
      return out;
    },
  },
  setup: {
    consoleUrl: "https://www.notion.so/profile/integrations",
    steps: [
      "Create a public integration in Notion's integrations dashboard (capabilities: read content, insert content).",
      "Add the redirect URI shown below and copy the OAuth Client ID and Secret here.",
      "Optional, for live updates: in the integration's Webhooks tab, add the webhook URL below with the page.created event. Notion then sends a verification token, which appears here for you to paste back into Notion.",
    ],
    needsWebhookSecret: false,
  },
};

// Export (FR-062) ------------------------------------------------------------------------------------

type Block = Record<string, unknown>;
const rt = (text: string) => [{ type: "text", text: { content: text.slice(0, 1900) } }];
const para = (text: string): Block => ({ object: "block", type: "paragraph", paragraph: { rich_text: rt(text) } });
const h2 = (text: string): Block => ({ object: "block", type: "heading_2", heading_2: { rich_text: rt(text) } });
const h3 = (text: string): Block => ({ object: "block", type: "heading_3", heading_3: { rich_text: rt(text) } });
const bullet = (text: string): Block => ({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(text) } });

/** Notion blocks for a recap snapshot: the same numbers, story, moments and reflection as the PDF. */
export function recapBlocks(s: { period: { label: string; from: string; to: string }; workspace: string; numbers: { label: string; value: number; change: string | null; definition: string }[]; chapters: { title: string; text: string; author: string; evidence: string[] }[]; moments: { date: string; kind: string; title: string }[]; reflection: string | null; model: string | null; status: string }): Block[] {
  const blocks: Block[] = [para(`${s.period.label} (${s.period.from} to ${s.period.to}) · ${s.workspace}. Exported from TrueZehn.`), h2("By the numbers")];
  for (const n of s.numbers) blocks.push(bullet(`${n.value} ${n.label}${n.change ? ` (${n.change})` : ""}. How this was counted: ${n.definition}`));
  if (s.status !== "insufficient" && s.chapters.length) {
    blocks.push(h2("The story"));
    for (const c of s.chapters) {
      blocks.push(h3(c.title), para(c.text), para(`${c.author === "ai" ? `AI interpretation${s.model ? ` (${s.model})` : ""}` : "Listed from records"}${c.evidence.length ? `. Evidence: ${c.evidence.join("; ")}` : ""}`));
    }
  }
  if (s.moments.length) {
    blocks.push(h2("Moments"));
    for (const m of s.moments.slice(0, 30)) blocks.push(bullet(`${m.date} · ${m.kind}: ${m.title}`));
  }
  if (s.reflection) blocks.push(h2("Reflection"), para(s.reflection));
  return blocks.slice(0, 100);
}

export async function notionParents(token: string): Promise<{ id: string; title: string }[]> {
  const r = await api<{ results: NotionPage[] }>(`${BASE}/search`, { method: "POST", headers: headers(token, { "Content-Type": "application/json" }), body: JSON.stringify({ filter: { property: "object", value: "page" }, page_size: 50 }), label: "Notion" });
  return r.results.filter((p) => !p.in_trash && !p.archived).map((p) => ({ id: p.id, title: notionTitle(p) || "Untitled" }));
}

export async function createNotionPage(token: string, parentId: string, title: string, children: Block[]): Promise<string> {
  const r = await api<{ url?: string }>(`${BASE}/pages`, {
    method: "POST",
    headers: headers(token, { "Content-Type": "application/json" }),
    body: JSON.stringify({ parent: { page_id: parentId }, properties: { title: { title: rt(title.slice(0, 200)) } }, children }),
    label: "Notion export",
  });
  return r.url ?? "";
}
