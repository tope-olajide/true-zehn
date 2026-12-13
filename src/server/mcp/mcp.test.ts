import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { avoidedTerms, briefingMarkdown, driftCheck, terms, type DriftRecord } from "./drift";
import { TOOL_SCOPES, toolAllowed } from "./scopes";
import { parseArgs, run } from "../../../public/cli/truezehn.mjs";

const rec = (id: string, title: string, text: string, status: DriftRecord["status"] = "active", type = "decision"): DriftRecord => ({ id, type, title, text, status, decidedOn: "2026-11-02" });

describe("@FR-100 drift check fixtures", () => {
  const records = [
    rec("d1", "Use Postgres full-text search for invoices", "We chose Postgres tsvector columns. Avoid Elasticsearch for invoice search: one more cluster to run."),
    rec("d2", "Store sessions in Redis", "Sessions live in Redis with a 30 minute expiry.", "superseded"),
    rec("d3", "Release on Tuesdays", "Releases go out Tuesday mornings after QA sign-off.", "active", "process"),
    rec("d4", "Old logo", "Use the blue logo.", "archived"),
  ];
  it("flags a plan that does what a decision says to avoid", () => {
    const r = driftCheck("Add Elasticsearch to speed up invoice search", records);
    expect(r.verdict).toBe("conflict");
    expect(r.conflicts[0]).toMatchObject({ id: "d1", matched: ["elasticsearch"] });
  });
  it("a conflict needs the whole avoided phrase", () => {
    const rs = [rec("d9", "Release rules", "We never deploy on Fridays.")];
    expect(driftCheck("Deploy the billing fix on Friday afternoon", rs).verdict).toBe("conflict");
    expect(driftCheck("Deploy the billing fix on Monday", rs).verdict).not.toBe("conflict");
  });
  it("warns when the plan relies on a replaced approach", () => {
    const r = driftCheck("Move session storage into Redis with longer expiry", records);
    expect(r.verdict).toBe("check");
    expect(r.replaced.map((f) => f.id)).toEqual(["d2"]);
  });
  it("lists related records to follow when aligned; ignores archived ones", () => {
    const r = driftCheck("Ship the billing release Tuesday after QA sign-off", records);
    expect(r.verdict).toBe("aligned");
    expect(r.follow.map((f) => f.id)).toEqual(["d3"]);
    expect(driftCheck("Use the blue logo on the site", records).follow.map((f) => f.id)).not.toContain("d4");
    expect(driftCheck("Rewrite the onboarding emails", records).summary).toMatch(/No related decisions/);
  });
  it("terms and avoided terms are stemmed and skip stop words", () => {
    expect(terms("The indexes are indexing")).toEqual(["index", "index"]);
    expect(avoidedTerms("Don't use MongoDB for billing.")).toEqual(["mongodb"]);
    expect(avoidedTerms("We never deploy on Fridays, ever.")).toEqual(["deploy", "friday"]);
  });
  it("the briefing links every line back to its record", () => {
    const md = briefingMarkdown({ workspace: "Acme", topic: null, decisions: [{ title: "Use Postgres", decidedOn: "2026-11-02", href: "https://x/w/a/memory/1" }], processes: [], goals: [{ title: "Search v2", status: "on_track", progress: 40, href: "https://x/w/a/goals/2" }], blockers: [], shipped: [] });
    expect(md).toContain("- Use Postgres (2026-11-02) <https://x/w/a/memory/1>");
    expect(md).toContain("- Search v2: on track, 40% <https://x/w/a/goals/2>");
    expect(md).not.toContain("Open blockers");
  });
});

describe("@FR-055 MCP tool permissions", () => {
  it("each tool needs its scope; writes need write scopes; unknown tools are never allowed", () => {
    expect(toolAllowed(["activities:read"], "agent_briefing")).toBe(true);
    expect(toolAllowed(["activities:read"], "log_work")).toBe(false);
    expect(toolAllowed(["activities:write"], "log_work")).toBe(true);
    expect(toolAllowed(["memory:read"], "drift_check")).toBe(true);
    expect(toolAllowed(["goals:read"], "post_goal_update")).toBe(false);
    expect(toolAllowed(["activities:read", "goals:write"], "delete_everything")).toBe(false);
    for (const [tool, scope] of Object.entries(TOOL_SCOPES)) if (tool === "log_work" || tool === "post_goal_update") expect(scope.endsWith(":write")).toBe(true);
  });
});

describe("@FR-068 CLI against a local instance", () => {
  let server: Server;
  let url = "";
  const seen: { method: string; path: string; auth: string | undefined; idem: string | undefined; body: string }[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        seen.push({ method: req.method!, path: req.url!, auth: req.headers.authorization, idem: req.headers["idempotency-key"] as string | undefined, body });
        const send = (s: number, o: unknown) => {
          res.writeHead(s, { "Content-Type": "application/json" });
          res.end(JSON.stringify(o));
        };
        if (req.headers.authorization !== `Bearer tzak_${"k".repeat(43)}`) return send(401, { error: "bad key" });
        if (req.url === "/api/v1/me") return send(200, { workspace: "acme", role: "member", scopes: ["activities:read"] });
        if (req.url === "/api/v1/activities" && req.method === "POST") return send(201, { id: "a1", duplicate: false });
        if (req.url?.startsWith("/api/v1/activities")) return send(200, { data: [{ occurred_at: "2026-12-16T10:00:00Z", kind: "shipped", title: "Billing", actor: { name: "Ada" } }], next_cursor: null });
        if (req.url === "/api/mcp") {
          const rpc = JSON.parse(body);
          const plan = { verdict: "conflict", summary: "1 recorded decision conflicts with this plan.", conflicts: [{ title: "Use Postgres", reason: "avoid elasticsearch", url: "u" }], replaced: [], follow: [] };
          return send(200, { jsonrpc: "2.0", id: rpc.id, result: { content: [{ type: "text", text: rpc.params.name === "drift_check" ? JSON.stringify(plan) : "# Agent briefing" }] } });
        }
        send(404, { error: "nope" });
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const a = server.address();
    url = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  });
  afterAll(() => server.close());
  const env = () => ({ TRUEZEHN_URL: url, TRUEZEHN_KEY: `tzak_${"k".repeat(43)}` }) as unknown as NodeJS.ProcessEnv;
  const noEnv = {} as NodeJS.ProcessEnv;
  const configPath = join(mkdtempSync(join(tmpdir(), "tz-cli-")), "cfg.json");

  it("parses flags", () => {
    expect(parseArgs(["log", "shipped", "Billing", "--private", "--id", "x1"])).toEqual({ pos: ["log", "shipped", "Billing"], flags: { private: true, id: "x1" } });
  });
  it("whoami, log (with an idempotency key), activity", async () => {
    expect((await run(["whoami"], { env: env(), configPath })).out).toBe("acme · member · activities:read");
    const r = await run(["log", "shipped", "Released", "1.8", "--id", "rel-18"], { env: env(), configPath });
    expect(r.out).toBe("Logged shipped: Released 1.8 (a1)");
    const post = seen.find((s) => s.method === "POST" && s.path === "/api/v1/activities")!;
    expect(post.idem).toBe("rel-18");
    expect(JSON.parse(post.body)).toEqual({ kind: "shipped", title: "Released 1.8", visibility: "workspace" });
    expect((await run(["activity", "--limit", "5"], { env: env(), configPath })).out).toContain("shipped  Billing  (Ada)");
  });
  it("brief and drift go through MCP; drift exits 2 on a conflict", async () => {
    expect((await run(["brief"], { env: env(), configPath })).out).toBe("# Agent briefing");
    const d = await run(["drift", "add", "elasticsearch"], { env: env(), configPath });
    expect(d.code).toBe(2);
    expect(d.out).toContain("CONFLICT  Use Postgres");
    expect(seen.filter((s) => s.path === "/api/mcp").every((s) => JSON.parse(s.body).method === "tools/call")).toBe(true);
  });
  it("login saves the config; a bad key fails with the server's message", async () => {
    expect((await run(["login", url, `tzak_${"k".repeat(43)}`], { env: noEnv, configPath })).out).toMatch(/Logged in to acme/);
    expect((await run(["whoami"], { env: noEnv, configPath })).out).toContain("acme");
    await expect(run(["whoami"], { env: { TRUEZEHN_URL: url, TRUEZEHN_KEY: `tzak_${"x".repeat(43)}` } as unknown as NodeJS.ProcessEnv, configPath })).rejects.toThrow(/401: bad key/);
  });
});
