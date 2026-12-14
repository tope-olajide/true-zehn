import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { asana, asanaHookKey, fromAsanaTask } from "./asana";
import { cloudIdFromSelf, fromConfluencePage, fromJiraIssue, jira } from "./atlassian";
import { needsRefresh } from "./engine";
import { hexEqual, verifyHs256Jwt } from "./http";
import { fromNotionPage, notion, NOTION_TOKEN_KEY, recapBlocks } from "./notion";
import { authorizeUrl, tokenRequest } from "./oauth";
import { PROVIDER_IDS, PROVIDERS } from "./registry";

const jwt = (secret: string, payload: Record<string, unknown>) => {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${enc({ alg: "HS256", typ: "JWT" })}.${enc(payload)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};
const h = (m: Record<string, string>) => ({ get: (k: string) => m[k.toLowerCase()] ?? null });
const secrets = (stored: Record<string, string> = {}, accept = true) => ({ appSecret: "client-secret", connectionSecret: async (k: string) => stored[k] ?? null, saveHandshake: async () => accept });

describe("@FR-028 @FR-105 OAuth and token refresh", () => {
  it("authorize URLs carry state, redirect and the provider's scopes", () => {
    const u = new URL(authorizeUrl(jira, "cid", "https://tz.example/cb", "st"));
    expect(u.origin + u.pathname).toBe("https://auth.atlassian.com/authorize");
    expect(u.searchParams.get("scope")).toContain("read:jira-work");
    expect(u.searchParams.get("scope")).toContain("offline_access");
    expect(u.searchParams.get("audience")).toBe("api.atlassian.com");
    expect(new URL(authorizeUrl(notion, "cid", "https://tz.example/cb", "st")).searchParams.get("owner")).toBe("user");
  });
  it("token requests use each provider's style", () => {
    const creds = { clientId: "id", clientSecret: "sec", webhookSecret: null };
    expect(JSON.parse(String(tokenRequest(jira, creds, { grant_type: "refresh_token", refresh_token: "r" }).init.body))).toEqual({ grant_type: "refresh_token", refresh_token: "r", client_id: "id", client_secret: "sec" });
    expect(String(tokenRequest(asana, creds, { grant_type: "authorization_code", code: "c" }).init.body)).toBe("grant_type=authorization_code&code=c&client_id=id&client_secret=sec");
    const n = tokenRequest(notion, creds, { grant_type: "authorization_code", code: "c" }).init;
    expect((n.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("id:sec").toString("base64")}`);
    expect(JSON.parse(String(n.body))).toEqual({ grant_type: "authorization_code", code: "c" });
  });
  it("refreshes five minutes before expiry; tokens without expiry never refresh", () => {
    const now = 1_000_000_000;
    expect(needsRefresh({ accessToken: "a", refreshToken: "r", expiresAt: now + 10 * 60_000 }, now)).toBe(false);
    expect(needsRefresh({ accessToken: "a", refreshToken: "r", expiresAt: now + 4 * 60_000 }, now)).toBe(true);
    expect(needsRefresh({ accessToken: "a", refreshToken: null, expiresAt: null }, now)).toBe(false);
  });
  it("every provider has setup steps and a history import", () => {
    for (const id of PROVIDER_IDS) {
      expect(PROVIDERS[id].setup.steps.length).toBeGreaterThan(0);
      expect(typeof PROVIDERS[id].history).toBe("function");
    }
  });
});

describe("@FR-028 Jira and Confluence", () => {
  const issue = { id: "10001", key: "ENG-7", self: "https://api.atlassian.com/ex/jira/11111111-2222-3333-4444-555555555555/rest/api/3/issue/10001", fields: { summary: "Fix login", resolutiondate: "2026-12-10T10:00:00.000+0000", status: { statusCategory: { key: "done" } }, assignee: { accountId: "acc-1", displayName: "Ada", emailAddress: "ADA@x.com" }, project: { name: "Eng" } } };
  it("Done issues become Shipped with a stable key and a browse link", () => {
    const a = fromJiraIssue(issue, "https://acme.atlassian.net")!;
    expect(a).toMatchObject({ kind: "shipped", title: "Done ENG-7: Fix login", url: "https://acme.atlassian.net/browse/ENG-7", user: { id: "acc-1", email: "ada@x.com" } });
    expect(a.key).toBe("jira:issue:10001:done:2026-12-10T10:00:00");
    expect(fromJiraIssue({ ...issue, fields: { ...issue.fields, status: { statusCategory: { key: "indeterminate" } } } }, "https://acme.atlassian.net")).toBeNull();
    expect(fromJiraIssue(issue, "https://evil.example")?.url).toBeNull();
    expect(cloudIdFromSelf(issue.self)).toBe("11111111-2222-3333-4444-555555555555");
  });
  it("webhooks are signed by Atlassian as an HS256 JWT with the app's client secret", async () => {
    const raw = JSON.stringify({ webhookEvent: "jira:issue_updated", issue });
    const ok = await jira.webhook!.verify(raw, h({ authorization: `Bearer ${jwt("client-secret", { exp: Math.floor(Date.now() / 1000) + 60 })}` }), new URL("https://tz.example/x"), secrets());
    expect(ok.kind === "ok" && ok.accountId).toBe("11111111-2222-3333-4444-555555555555");
    const bad = await jira.webhook!.verify(raw, h({ authorization: `Bearer ${jwt("other", {})}` }), new URL("https://tz.example/x"), secrets());
    expect(bad).toMatchObject({ kind: "reject", status: 401 });
    expect(verifyHs256Jwt(jwt("s", { exp: 1 }), "s")).toBeNull();
  });
  it("Confluence pages become Progress", () => {
    const a = fromConfluencePage({ content: { id: "98", type: "page", title: "Runbook", _links: { webui: "/spaces/ENG/pages/98" }, history: { createdDate: "2026-12-01T09:00:00Z", createdBy: { accountId: "acc-2", displayName: "Bea" } } }, resultGlobalContainer: { title: "Engineering" } }, "https://acme.atlassian.net")!;
    expect(a).toMatchObject({ key: "confluence:page:98:created", kind: "progress", title: 'Published "Runbook"', url: "https://acme.atlassian.net/wiki/spaces/ENG/pages/98", body: "In Engineering" });
    expect(fromConfluencePage({ content: { id: "1", type: "blogpost", history: { createdDate: "2026-12-01T09:00:00Z" } } }, "")).toBeNull();
  });
});

describe("@FR-028 Asana handshakes and signatures", () => {
  const url = new URL("https://tz.example/api/webhooks/connect/asana?c=11111111-1111-1111-1111-111111111111&p=1203");
  it("completed tasks become Shipped", () => {
    expect(fromAsanaTask({ gid: "55", name: "Ship it", completed: true, completed_at: "2026-12-02T10:00:00.000Z", permalink_url: "https://app.asana.com/0/1/55", assignee: { gid: "u7", name: "Cy" } })).toMatchObject({ kind: "shipped", title: 'Completed "Ship it"', user: { id: "u7" } });
    expect(fromAsanaTask({ gid: "56", completed: false })).toBeNull();
    expect(asanaHookKey(url)).toBe("asana/11111111-1111-1111-1111-111111111111/1203");
    expect(asanaHookKey(new URL("https://tz.example/x?c=bad&p=1"))).toBeNull();
  });
  it("answers the handshake only when expected, echoing X-Hook-Secret", async () => {
    const ok = await asana.webhook!.verify("", h({ "x-hook-secret": "abcdefghijklmnop1234" }), url, secrets());
    expect(ok.kind).toBe("handshake");
    if (ok.kind === "handshake") expect(ok.respond.headers.get("X-Hook-Secret")).toBe("abcdefghijklmnop1234");
    expect(await asana.webhook!.verify("", h({ "x-hook-secret": "abcdefghijklmnop1234" }), url, secrets({}, false))).toMatchObject({ kind: "reject", status: 403 });
  });
  it("checks X-Hook-Signature with the stored secret", async () => {
    const raw = '{"events":[]}';
    const stored = { "asana/11111111-1111-1111-1111-111111111111/1203": "hooksecret" };
    const sig = createHmac("sha256", "hooksecret").update(raw).digest("hex");
    expect((await asana.webhook!.verify(raw, h({ "x-hook-signature": sig }), url, secrets(stored))).kind).toBe("ok");
    expect(await asana.webhook!.verify(raw, h({ "x-hook-signature": "00" }), url, secrets(stored))).toMatchObject({ kind: "reject", status: 401 });
  });
});

describe("@FR-028 @FR-062 Notion import, webhook and export", () => {
  it("new pages become Progress", () => {
    expect(fromNotionPage({ object: "page", id: "p1", created_time: "2026-12-03T10:00:00.000Z", url: "https://www.notion.so/Plan-p1", created_by: { id: "nu1" }, properties: { Name: { type: "title", title: [{ plain_text: "Q1 plan" }] } } })).toMatchObject({ key: "notion:page:p1:created", title: 'Wrote "Q1 plan"', user: { id: "nu1" } });
    expect(fromNotionPage({ object: "page", id: "p2", created_time: "2026-12-03T10:00:00.000Z", in_trash: true })).toBeNull();
  });
  it("captures the verification token, then requires X-Notion-Signature", async () => {
    const hs = await notion.webhook!.verify(JSON.stringify({ verification_token: "secret_abcdefghijklmnopqrstuvwxyz" }), h({}), new URL("https://tz.example/x"), secrets());
    expect(hs.kind).toBe("handshake");
    // Notion signs the verification request with the token itself; that must still be accepted.
    const vt = ["secret", "x".repeat(40)].join("_");
    const vraw = JSON.stringify({ verification_token: vt });
    const vsig = `sha256=${createHmac("sha256", vt).update(vraw).digest("hex")}`;
    expect((await notion.webhook!.verify(vraw, h({ "x-notion-signature": vsig }), new URL("https://tz.example/x"), secrets())).kind).toBe("handshake");
    // "Resend token" sends the same token again once it's stored: still fine.
    expect((await notion.webhook!.verify(vraw, h({ "x-notion-signature": vsig }), new URL("https://tz.example/x"), secrets({ [NOTION_TOKEN_KEY]: vt }))).kind).toBe("handshake");
    const raw = JSON.stringify({ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", type: "page.created", workspace_id: "ws1", entity: { id: "p1", type: "page" } });
    const stored = { [NOTION_TOKEN_KEY]: "secret_token" };
    const sig = `sha256=${createHmac("sha256", "secret_token").update(raw).digest("hex")}`;
    const ok = await notion.webhook!.verify(raw, h({ "x-notion-signature": sig }), new URL("https://tz.example/x"), secrets(stored));
    expect(ok.kind === "ok" && ok.accountId).toBe("ws1");
    expect(await notion.webhook!.verify(raw, h({ "x-notion-signature": "sha256=00" }), new URL("https://tz.example/x"), secrets(stored))).toMatchObject({ kind: "reject", status: 401 });
  });
  it("recap export carries every number with its label", () => {
    const blocks = recapBlocks({ period: { label: "December 2026", from: "2026-12-01", to: "2026-12-31" }, workspace: "Acme", numbers: [{ label: "things shipped", value: 4, change: "+2 vs the previous period (2)", definition: "Work logged as Shipped." }], chapters: [{ title: "Shipping", text: "Shipped 4.", author: "ai", evidence: ["Invoices v2"] }], moments: [], reflection: "Proud.", model: "m", status: "ready" });
    const text = JSON.stringify(blocks);
    expect(text).toContain("4 things shipped (+2 vs the previous period (2))");
    expect(text).toContain("Proud.");
    expect(blocks.length).toBeLessThanOrEqual(100);
  });
  it("hex comparison is constant-time and rejects non-hex", () => {
    expect(hexEqual("abcd", "ABCD")).toBe(true);
    expect(hexEqual("abcd", "zz")).toBe(false);
  });
});
